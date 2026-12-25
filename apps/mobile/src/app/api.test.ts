import { setLocale } from '@omf-mes/i18n';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createAppApiClient } from './api';
import { createOutboxTransport } from './outbox-transport';
import { workWarehouse } from '../patterns/work-warehouse';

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
  workWarehouse.clear();
  workWarehouse.takeRevoked();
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

describe('createAppApiClient — 선택한 창고를 서버에 알린다', () => {
  const entry = {
    id: 'e-1',
    label: '위치 이동',
    idempotencyKey: 'key-1',
    method: 'POST' as const,
    path: '/logistics/location-moves',
    body: {},
    occurredAt: '2026-12-25T00:00:00.000Z',
    confirmation: 'pending' as const,
  };
  const warehouses = (requests: Request[]) =>
    requests.map((request) => request.headers.get('X-Warehouse-Id'));

  it('선택한 창고를 싣고, 기기 자신의 정보에는 싣지 않는다', async () => {
    const requests = sent();
    const api = createAppApiClient('http://api.test');
    const read = () => api.client.GET('/mdm/shifts', { params: { query: { page: 1, size: 1 } } });

    await read();
    workWarehouse.choose(31, '100028');
    await read();
    await api.client.GET('/mdm/terminals/{terminalId}', { params: { path: { terminalId: 7 } } });

    expect(warehouses(requests)).toEqual([null, '31', null]);
  });

  it('전송 대기 작업은 지금 창고가 아니라 작업한 창고로 보낸다', async () => {
    const requests = sent();
    const transport = createOutboxTransport(createAppApiClient('http://api.test'));

    workWarehouse.choose(31, '100028');
    await transport({ ...entry, warehouseId: 22 });
    await transport(entry);

    expect(warehouses(requests)).toEqual(['22', null]);
  });

  it('서버가 지정되지 않은 창고라고 거절하면 기본 창고로 돌아간다', async () => {
    vi.stubGlobal('fetch', () =>
      Promise.resolve(
        new Response(JSON.stringify({ errors: [{ code: 'TERMINAL_WAREHOUSE_NOT_ASSIGNED' }] }), {
          status: 403,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );
    workWarehouse.choose(31, '100028');

    await createAppApiClient('http://api.test').client.GET('/mdm/shifts', {
      params: { query: { page: 1, size: 1 } },
    });

    expect(workWarehouse.current()).toBeNull();
    expect(workWarehouse.takeRevoked()).toBe(true);
  });
});
