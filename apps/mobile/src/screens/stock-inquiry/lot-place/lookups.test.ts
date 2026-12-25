import { waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderHookWithProviders,
  type StubRoute,
} from '../../../test/api-harness';
import { useReferenceNames } from './lookups';
import type { InventoryBalance } from './queries';

const balance = (overrides: Partial<InventoryBalance> = {}): InventoryBalance =>
  ({
    groupBy: 'LOCATION',
    warehouseId: 11,
    warehouseName: '1공장 자재창고',
    locationId: 21,
    locationCode: 'A-01-03',
    locationName: '3단 선반',
    itemId: 31,
    itemCode: 'ABC-123',
    ownershipTypeCode: 'OWNED',
    onHandQty: 120,
    reservedQty: 20,
    pickedQty: 0,
    blockedQty: 0,
    availableQty: 100,
    uomId: 41,
    ...overrides,
  }) as InventoryBalance;

const route = (pathname: string, body: unknown, seen?: URL[]): StubRoute => ({
  match: (request) => new URL(request.url).pathname === pathname,
  respond: (request) => {
    seen?.push(new URL(request.url));
    return jsonResponse(body);
  },
});

const itemRoute = (id: number, seen?: URL[]) =>
  route(`/mdm/items/${id}`, { item: { itemCode: 'ABC-123' } }, seen);

const uomRoute = (seen?: URL[]) =>
  route('/mdm/uoms', { items: [{ uomId: 41, uomCode: 'EA' }], page: {} }, seen);

const allRoutes = (seen?: URL[]): StubRoute[] => [itemRoute(31, seen), uomRoute(seen)];

describe('참조 이름 해석', () => {
  it('창고·위치·품목을 되짚어 부르지 않고 응답에서 푼다', async () => {
    const seen: URL[] = [];
    const fetch = createStubFetch(allRoutes(seen));

    const { result } = renderHookWithProviders(() => useReferenceNames([balance()]), { fetch });

    expect(result.current.warehouse(11)).toEqual({ kind: 'named', label: '1공장 자재창고' });
    expect(result.current.location(21)).toEqual({ kind: 'named', label: '3단 선반 (A-01-03)' });
    expect(result.current.item(31)).toEqual({ kind: 'named', label: 'ABC-123' });

    await waitFor(() => {
      expect(result.current.uom(41)).toEqual({ kind: 'named', label: 'EA' });
    });

    expect(seen.filter((url) => url.pathname.startsWith('/mdm/warehouses'))).toHaveLength(0);
    expect(seen.filter((url) => url.pathname.startsWith('/mdm/locations'))).toHaveLength(0);
    expect(seen.filter((url) => url.pathname.startsWith('/mdm/items'))).toHaveLength(0);
  });

  it('위치 이름이 비면 코드만 보인다', () => {
    const fetch = createStubFetch(allRoutes());

    const { result } = renderHookWithProviders(
      () => useReferenceNames([balance({ locationName: null })]),
      { fetch },
    );

    expect(result.current.location(21)).toEqual({ kind: 'named', label: 'A-01-03' });
  });

  it('별칭이 있으면 별칭 (위치코드)로 보인다', () => {
    const fetch = createStubFetch(allRoutes());

    const { result } = renderHookWithProviders(
      () => useReferenceNames([balance({ locationAliasName: 'A1.1' })]),
      { fetch },
    );

    expect(result.current.location(21)).toEqual({ kind: 'named', label: 'A1.1 (A-01-03)' });
  });

  it('위치 이름이 코드와 같으면 한 번만 적는다', () => {
    const fetch = createStubFetch(allRoutes());

    const { result } = renderHookWithProviders(
      () => useReferenceNames([balance({ locationName: 'A-01-03' })]),
      { fetch },
    );

    expect(result.current.location(21)).toEqual({ kind: 'named', label: 'A-01-03' });
  });

  it('여러 위치에 나뉜 LOT은 위치마다 이름을 푼다', () => {
    const fetch = createStubFetch(allRoutes());

    const { result } = renderHookWithProviders(
      () =>
        useReferenceNames([
          balance(),
          balance({ locationId: 22, locationCode: 'B-02-01', locationName: '평치장' }),
        ]),
      { fetch },
    );

    expect(result.current.location(22)).toEqual({ kind: 'named', label: '평치장 (B-02-01)' });
    expect(result.current.location(21)).toEqual({ kind: 'named', label: '3단 선반 (A-01-03)' });
  });

  it('번호가 비면 부르지 않고 빈 값으로 둔다', () => {
    const seen: URL[] = [];
    const fetch = createStubFetch(allRoutes(seen));

    const { result } = renderHookWithProviders(
      () => useReferenceNames([balance({ locationId: null })]),
      { fetch },
    );

    expect(result.current.location(null)).toEqual({ kind: 'empty' });
    expect(result.current.item(null)).toEqual({ kind: 'empty' });
    expect(seen.filter((url) => url.pathname.startsWith('/mdm/items'))).toHaveLength(0);
  });

  it('잔액이 없는 LOT 의 품목만 되짚어 부른다', async () => {
    const seen: URL[] = [];
    const fetch = createStubFetch(allRoutes(seen));

    const { result } = renderHookWithProviders(() => useReferenceNames([], 31), { fetch });

    expect(result.current.item(31)).toEqual({ kind: 'loading' });

    await waitFor(() => {
      expect(result.current.item(31)).toEqual({ kind: 'named', label: 'ABC-123' });
    });

    expect(seen.filter((url) => url.pathname.startsWith('/mdm/items'))).toHaveLength(1);
  });

  it('잔액이 품목 코드를 실어 오면 되짚어 부르지 않는다', () => {
    const seen: URL[] = [];
    const fetch = createStubFetch(allRoutes(seen));

    const { result } = renderHookWithProviders(() => useReferenceNames([balance()], 31), { fetch });

    expect(result.current.item(31)).toEqual({ kind: 'named', label: 'ABC-123' });
    expect(seen.filter((url) => url.pathname.startsWith('/mdm/items'))).toHaveLength(0);
  });

  it('품목 조회가 실패하면 실패로 둔다', async () => {
    const fetch = createStubFetch([
      {
        match: (request) => new URL(request.url).pathname === '/mdm/items/31',
        respond: () => jsonResponse({ code: 'INTERNAL' }, { status: 500 }),
      },
      uomRoute(),
    ]);

    const { result } = renderHookWithProviders(() => useReferenceNames([], 31), { fetch });

    await waitFor(() => {
      expect(result.current.item(31)).toEqual({ kind: 'failed' });
    });
  });

  it('목록에 없는 단위는 알 수 없음으로 둔다', async () => {
    const fetch = createStubFetch(allRoutes());

    const { result } = renderHookWithProviders(() => useReferenceNames([balance()]), { fetch });

    await waitFor(() => {
      expect(result.current.uom(41).kind).toBe('named');
    });
    expect(result.current.uom(99)).toEqual({ kind: 'unknown' });
  });

  it('미사용 단위까지 받는다', async () => {
    const seen: URL[] = [];
    const fetch = createStubFetch(allRoutes(seen));

    const { result } = renderHookWithProviders(() => useReferenceNames([balance()]), { fetch });

    await waitFor(() => {
      expect(result.current.uom(41).kind).toBe('named');
    });
    const uomCall = seen.find((url) => url.pathname === '/mdm/uoms');
    expect(uomCall?.searchParams.get('includeInactive')).toBe('true');
  });
});
