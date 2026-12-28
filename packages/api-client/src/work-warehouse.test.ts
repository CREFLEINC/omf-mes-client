import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  WAREHOUSE_HEADER,
  WAREHOUSE_NOT_ASSIGNED_CODE,
  applyWarehouseHeader,
  createWorkWarehouseStore,
  managedWarehousesOf,
  warehouseHeaderOf,
  wasWarehouseRefused,
} from './work-warehouse';

const requestTo = (path: string, warehouse?: string): Request =>
  new Request(`http://api.test${path}`, {
    headers: warehouse === undefined ? {} : { [WAREHOUSE_HEADER]: warehouse },
  });

const headerAfter = (request: Request, chosenId: number | null): string | null => {
  applyWarehouseHeader(request, chosenId);
  return request.headers.get(WAREHOUSE_HEADER);
};

const refusal = (code: string, status = 403): Response =>
  new Response(JSON.stringify({ errors: [{ scope: 'screen', code, message: '거절' }] }), {
    status,
  });

const memoryStorage = () => {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
  };
};

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage());
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('applyWarehouseHeader', () => {
  it('선택한 창고가 없으면 헤더를 붙이지 않는다', () => {
    expect(headerAfter(requestTo('/logistics/picking-orders'), null)).toBeNull();
  });

  it('선택한 창고를 붙이고, 요청이 창고를 이미 정했으면 그대로 둔다', () => {
    expect(headerAfter(requestTo('/logistics/picking-orders'), 31)).toBe('31');
    expect(headerAfter(requestTo('/logistics/picking-orders', '22'), 31)).toBe('22');
  });

  it('기본 창고로 보내는 요청에는 지금 선택한 창고를 붙이지 않는다', () => {
    expect(headerAfter(requestTo('/logistics/x', warehouseHeaderOf(null)), 31)).toBeNull();
    expect(headerAfter(requestTo('/logistics/x', warehouseHeaderOf(undefined)), null)).toBeNull();
    expect(warehouseHeaderOf(22)).toBe('22');
  });

  it('기기 자신의 정보를 읽는 요청에는 붙이지 않는다', () => {
    expect(headerAfter(requestTo('/mdm/terminals/7'), 31)).toBeNull();
    expect(headerAfter(requestTo('/api/mdm/terminals/7/accessible-screens'), 31)).toBeNull();
    expect(headerAfter(requestTo('/mdm/terminals/7', '22'), 31)).toBeNull();
  });
});

describe('wasWarehouseRefused', () => {
  const sent = requestTo('/logistics/picking-orders', '31');

  it('선택한 창고가 지정 해제되어 거절된 응답만 참이고, 본문은 그대로 읽힌다', async () => {
    const response = refusal(WAREHOUSE_NOT_ASSIGNED_CODE);
    expect(await wasWarehouseRefused(sent, response, 31)).toBe(true);
    expect(await response.json()).toHaveProperty('errors');
  });

  it.each([
    ['다른 권한 거절', sent, refusal('FORBIDDEN'), 31],
    ['다른 상태 코드', sent, refusal(WAREHOUSE_NOT_ASSIGNED_CODE, 409), 31],
    [
      '전에 저장한 다른 창고의 요청',
      requestTo('/x', '22'),
      refusal(WAREHOUSE_NOT_ASSIGNED_CODE),
      31,
    ],
    ['선택이 없음', sent, refusal(WAREHOUSE_NOT_ASSIGNED_CODE), null],
    ['본문이 JSON 이 아님', sent, new Response('x', { status: 403 }), 31],
  ])('%s 은 아니다', async (_name, request, response, chosenId) => {
    expect(await wasWarehouseRefused(request, response, chosenId)).toBe(false);
  });
});

describe('createWorkWarehouseStore', () => {
  it('마지막에 선택한 창고를 다시 켜도 기억한다', () => {
    createWorkWarehouseStore('k').choose(31, '100028');
    expect(createWorkWarehouseStore('k').current()).toBe(31);
  });

  it('같은 사번이면 유지하고 다른 사번이면 기본 창고로 돌아간다', () => {
    const store = createWorkWarehouseStore('k');
    store.choose(31, '100028');
    store.startFor('100028');
    expect(store.current()).toBe(31);
    store.startFor('100029');
    expect(store.current()).toBeNull();
    expect(createWorkWarehouseStore('k').current()).toBeNull();
  });

  it('사번을 입력하기 전에 선택한 창고는 처음 입력한 사번의 것이 된다', () => {
    const store = createWorkWarehouseStore('k');
    store.choose(31, null);
    store.startFor('100028');
    expect(store.current()).toBe(31);
    store.startFor('100029');
    expect(store.current()).toBeNull();
  });

  it('창고가 바뀔 때만 알린다', () => {
    const store = createWorkWarehouseStore('k');
    const listener = vi.fn();
    const stop = store.subscribe(listener);
    store.choose(31, null);
    store.choose(31, '100028');
    store.clear();
    store.clear();
    expect(listener).toHaveBeenCalledTimes(2);
    stop();
    store.choose(22, null);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('새 작업에는 선택한 창고를, 선택하지 않았으면 기억해 둔 기본 창고를 남긴다', () => {
    const store = createWorkWarehouseStore('k');
    expect(store.forNewWork()).toBeNull();
    store.rememberDefault(32);
    expect(store.forNewWork()).toBe(32);
    expect(store.current()).toBeNull();
    expect(createWorkWarehouseStore('k').forNewWork()).toBe(32);

    store.choose(31, null);
    expect(store.forNewWork()).toBe(31);
    store.clear();
    store.rememberDefault(null);
    expect(store.forNewWork()).toBeNull();
    expect(createWorkWarehouseStore('k').forNewWork()).toBeNull();
  });

  it('지정 해제로 돌아온 것은 한 번만 알려 준다', () => {
    const store = createWorkWarehouseStore('k');
    store.revoke();
    expect(store.takeRevoked()).toBe(false);
    store.choose(31, null);
    store.revoke();
    expect(store.current()).toBeNull();
    expect(store.takeRevoked()).toBe(true);
    expect(store.takeRevoked()).toBe(false);
  });

  it.each(['{', '"x"', '{"warehouseId":"31"}', 'null'])('깨진 저장값 %s 은 버린다', (raw) => {
    globalThis.localStorage.setItem('k', raw);
    expect(createWorkWarehouseStore('k').current()).toBeNull();
  });
});

describe('managedWarehousesOf', () => {
  it('창고 목록을 주지 않는 서버의 단말은 빈 목록이다', () => {
    expect(managedWarehousesOf(undefined)).toEqual([]);
    expect(managedWarehousesOf({ terminalId: 1 } as never)).toEqual([]);
  });
});
