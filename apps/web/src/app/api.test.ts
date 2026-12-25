import { setLocale } from '@omf-mes/i18n';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { setCandidateTerminalToken } from '../patterns/pop-terminal-token';
import { popWorkWarehouse } from '../patterns/pop-work-warehouse';
import { fetchInChosenLanguage } from './api';

const sent = (): Request[] => {
  const requests: Request[] = [];
  vi.stubGlobal('fetch', (request: Request) => {
    requests.push(request);
    return Promise.resolve(new Response('{}', { headers: { 'Content-Type': 'application/json' } }));
  });
  return requests;
};

afterEach(() => {
  setCandidateTerminalToken(null);
  popWorkWarehouse.clear();
  popWorkWarehouse.takeRevoked();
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

    vi.stubEnv('VITE_API_BASE_URL', 'http://localhost/api');
    vi.resetModules();
    const { apiClient } = await import('./api');
    const fresh = await import('@omf-mes/i18n');

    fresh.setLocale('vi');
    await apiClient.client.GET('/mdm/shifts', { params: { query: { page: 1, size: 1 } } });

    expect(requests).toHaveLength(1);
    expect(requests[0]?.headers.get('Accept-Language')).toBe('vi');
  });
});

describe('fetchInChosenLanguage — 창고 POP 이 선택한 창고를 서버에 알린다', () => {
  const warehouseOf = async (url: string): Promise<string | null> => {
    const requests = sent();
    await fetchInChosenLanguage(new Request(url));
    return requests[0]?.headers.get('X-Warehouse-Id') ?? null;
  };

  it('POP 단말이 선택한 창고를 싣고, 단말 자신의 정보에는 싣지 않는다', async () => {
    setCandidateTerminalToken('token');
    expect(await warehouseOf('http://localhost/api/logistics/picking-orders')).toBeNull();

    popWorkWarehouse.choose(31, '2048');
    expect(await warehouseOf('http://localhost/api/logistics/picking-orders')).toBe('31');
    expect(await warehouseOf('http://localhost/api/mdm/terminals/7')).toBeNull();
  });

  it('관리웹처럼 단말 토큰이 없으면 싣지 않는다', async () => {
    popWorkWarehouse.choose(31, '2048');
    expect(await warehouseOf('http://localhost/api/logistics/picking-orders')).toBeNull();
  });

  it('서버가 지정되지 않은 창고라고 거절하면 기본 창고로 돌아간다', async () => {
    setCandidateTerminalToken('token');
    popWorkWarehouse.choose(31, '2048');
    vi.stubGlobal('fetch', () =>
      Promise.resolve(
        new Response(
          JSON.stringify({ errors: [{ code: 'TERMINAL_WAREHOUSE_NOT_ASSIGNED', message: 'x' }] }),
          { status: 403, headers: { 'Content-Type': 'application/json' } },
        ),
      ),
    );

    const response = await fetchInChosenLanguage(new Request('http://localhost/api/logistics/x'));

    expect(response.status).toBe(403);
    expect(popWorkWarehouse.current()).toBeNull();
    expect(popWorkWarehouse.takeRevoked()).toBe(true);
  });
});
