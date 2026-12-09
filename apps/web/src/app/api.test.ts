import { setLocale } from '@omf-mes/i18n';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { fetchInChosenLanguage } from './api';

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
  vi.unstubAllEnvs();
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

    /* 기준 주소는 개발자 PC 의 `.env.local` 을 따르지 않게 여기서 정한다(상대 주소면 시험 환경이 못 읽는다). */
    vi.stubEnv('VITE_API_BASE_URL', 'http://localhost/api');
    vi.resetModules();
    const { apiClient } = await import('./api');
    /* 모듈을 새로 실었으므로 언어도 새로 실린 쪽에 정한다. */
    const fresh = await import('@omf-mes/i18n');

    fresh.setLocale('vi');
    await apiClient.client.GET('/mdm/shifts', { params: { query: { page: 1, size: 1 } } });

    expect(requests).toHaveLength(1);
    expect(requests[0]?.headers.get('Accept-Language')).toBe('vi');
  });
});
