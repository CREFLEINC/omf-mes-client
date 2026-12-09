import { setLocale } from '@omf-mes/i18n';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { apiClient, fetchInChosenLanguage } from './api';

/*
 * 요청에 고른 화면 언어를 싣는다(작업자 관점 점검 상-3) — 서버가 거절 문구를 그 언어로 답한다.
 */
const sent = (): Request[] => {
  const requests: Request[] = [];
  vi.stubGlobal('fetch', (request: Request) => {
    requests.push(request);
    return Promise.resolve(new Response('{}', { headers: { 'Content-Type': 'application/json' } }));
  });
  return requests;
};

afterEach(() => {
  setLocale('ko');
  vi.unstubAllGlobals();
});

describe('fetchInChosenLanguage — 고른 화면 언어를 서버에 알린다', () => {
  it('고른 언어를 Accept-Language 로 싣는다', async () => {
    const requests = sent();

    setLocale('vi');
    await fetchInChosenLanguage(new Request('http://localhost/api/x'));
    setLocale('ko');
    await fetchInChosenLanguage(new Request('http://localhost/api/x'));

    expect(requests.map((request) => request.headers.get('Accept-Language'))).toEqual(['vi', 'ko']);
  });

  it('브라우저가 붙여 둔 값이 있어도 고른 언어로 바꾼다', async () => {
    const requests = sent();

    setLocale('ko');
    await fetchInChosenLanguage(
      new Request('http://localhost/api/x', { headers: { 'Accept-Language': 'vi-VN,vi;q=0.9' } }),
    );

    expect(requests[0]?.headers.get('Accept-Language')).toBe('ko');
  });

  it('공용 클라이언트의 요청에 실린다', async () => {
    const requests = sent();

    setLocale('vi');
    await apiClient.client.GET('/mdm/shifts', { params: { query: { page: 1, size: 1 } } });

    expect(requests).toHaveLength(1);
    expect(requests[0]?.headers.get('Accept-Language')).toBe('vi');
  });
});
