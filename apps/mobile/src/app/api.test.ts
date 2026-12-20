import { setLocale } from '@omf-mes/i18n';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createAppApiClient } from './api';
import { createOutboxTransport } from './outbox-transport';

const sent = (): Request[] => {
  const requests: Request[] = [];
  vi.stubGlobal('fetch', (request: Request) => {
    requests.push(request);
    return Promise.resolve(new Response('{}', { headers: { 'Content-Type': 'application/json' } }));
  });
  return requests;
};

const languages = (requests: Request[]): (string | null)[] =>
  requests.map((request) => request.headers.get('Accept-Language'));

afterEach(() => {
  setLocale('ko');
  vi.unstubAllGlobals();
});

describe('createAppApiClient — 고른 화면 언어를 서버에 알린다', () => {
  it('요청을 보낼 때의 언어를 Accept-Language 로 싣는다', async () => {
    const requests = sent();
    const api = createAppApiClient('http://api.test');

    setLocale('vi');
    await api.client.GET('/mdm/shifts', { params: { query: { page: 1, size: 1 } } });
    setLocale('ko');
    await api.client.GET('/mdm/shifts', { params: { query: { page: 1, size: 1 } } });

    expect(languages(requests)).toEqual(['vi', 'ko']);
  });

  it('기기 언어가 붙어 있어도 고른 언어로 바꾼다', async () => {
    const requests = sent();
    const api = createAppApiClient('http://api.test');

    setLocale('ko');
    await api.client.GET('/mdm/shifts', {
      params: { query: { page: 1, size: 1 } },
      headers: { 'Accept-Language': 'vi-VN,vi;q=0.9' },
    });

    expect(languages(requests)).toEqual(['ko']);
  });

  it('전송 대기에서 보내는 요청에도 싣는다', async () => {
    const requests = sent();
    const transport = createOutboxTransport(createAppApiClient('http://api.test'));

    setLocale('vi');
    await transport({
      id: 'e-1',
      label: '설비 고장 보고',
      idempotencyKey: 'key-1',
      method: 'POST',
      path: '/maintenance/breakdowns',
      body: { equipmentId: 7 },
      occurredAt: '2026-09-01T00:00:00.000Z',
      confirmation: 'pending',
    });

    expect(languages(requests)).toEqual(['vi']);
    expect(requests[0]?.headers.get('Idempotency-Key')).toBe('key-1');
  });
});
