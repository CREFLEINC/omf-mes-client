import { messages } from '@omf-mes/i18n';
import { waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderHookWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import {
  itemFixtures,
  locationFixtures,
  lotFixturesByItem,
  PARTNER_LABEL,
  partnerFixtures,
  SAMPLE_PARTNER_ROLE,
  uomFixtures,
  warehouseFixtures,
} from './fixtures';
import {
  describeReference,
  isLotHeld,
  isTruncated,
  LOT_PAGE_SIZE,
  lookupNote,
  toReference,
  useDisposalPartnerOptions,
  useItemNames,
  useLocationOptions,
  useLotOptions,
  usePartnerNames,
  useUomOptions,
  useWarehouseOptions,
  type LotReferenceSource,
  type ReferenceSource,
} from './lookups';

const t = messages.disposalIssue;

const WAREHOUSES_PATH = '/mdm/warehouses';
const WAREHOUSE_LABEL = 'SAMPLE-WH-01 · 합성 폐기창고 가';

const source = (overrides: Partial<ReferenceSource> = {}): ReferenceSource => ({
  entries: [{ value: '9701', label: WAREHOUSE_LABEL, isActive: true }],
  isError: false,
  isLoading: false,
  truncated: false,
  ...overrides,
});

describe('toReference', () => {
  it('목록에 있으면 이름으로 푼다', () => {
    expect(toReference(source(), 9701)).toEqual({ kind: 'named', label: WAREHOUSE_LABEL });
  });

  it('아직 오지 않은 것과 목록에 없는 것을 가른다', () => {
    expect(toReference(source({ entries: [], isLoading: true }), 9701)).toEqual({
      kind: 'loading',
    });
    expect(toReference(source({ entries: [] }), 9701)).toEqual({ kind: 'unknown' });
  });

  it('실패가 미도착·목록에 없음보다 앞선다', () => {
    expect(toReference(source({ isError: true, isLoading: true, entries: [] }), 9701)).toEqual({
      kind: 'failed',
    });
  });

  it('번호가 없으면 목록에 없음으로 본다', () => {
    expect(toReference(source(), null)).toEqual({ kind: 'unknown' });
    expect(toReference(source(), undefined)).toEqual({ kind: 'unknown' });
  });

  it('어느 갈래에도 번호를 담지 않는다', () => {
    for (const state of [
      toReference(source(), 9701),
      toReference(source({ entries: [] }), 9799),
      toReference(source({ isLoading: true, entries: [] }), 9701),
      toReference(source({ isError: true, entries: [] }), 9701),
    ]) {
      expect(JSON.stringify(state)).not.toContain('9701');
      expect(JSON.stringify(state)).not.toContain('9799');
    }
  });
});

describe('describeReference', () => {
  it('네 갈래의 문구가 서로 다르다', () => {
    const texts = [
      describeReference({ kind: 'named', label: WAREHOUSE_LABEL }),
      describeReference({ kind: 'unknown' }),
      describeReference({ kind: 'loading' }),
      describeReference({ kind: 'failed' }),
    ];

    expect(texts).toEqual([
      WAREHOUSE_LABEL,
      t.values.unknown,
      t.values.referenceLoading,
      t.values.referenceFailed,
    ]);
    expect(new Set(texts).size).toBe(4);
  });
});

describe('isTruncated · lookupNote', () => {
  it('전체 건수가 받은 건수보다 많으면 잘린 것이다', () => {
    expect(isTruncated({ page: 1, size: 50, total: 120 }, 50)).toBe(true);
    expect(isTruncated({ page: 1, size: 50, total: 50 }, 50)).toBe(false);
  });

  it('실패가 잘림보다 앞선다', () => {
    expect(lookupNote({ isError: true, truncated: true })).toBe(t.filters.lookupFailed);
    expect(lookupNote({ isError: false, truncated: true })).toBe(t.filters.lookupTruncated);
    expect(lookupNote({ isError: false, truncated: false })).toBeUndefined();
  });
});

const warehousesFetch = (
  page: Partial<{ page: number; size: number; total: number }> = {},
): { fetch: ReturnType<typeof createStubFetch>; urls: URL[] } => {
  const urls: URL[] = [];

  const fetch = createStubFetch([
    {
      match: (request) => new URL(request.url).pathname === WAREHOUSES_PATH,
      respond: (request) => {
        urls.push(new URL(request.url));

        return jsonResponse({
          items: warehouseFixtures,
          page: { page: 1, size: 50, total: warehouseFixtures.length, ...page },
        });
      },
    },
  ]);

  return { fetch, urls };
};

describe('useWarehouseOptions', () => {
  it('「코드 · 이름」으로 풀고 유형 코드를 함께 나른다', async () => {
    const { fetch } = warehousesFetch();
    const { result } = renderHookWithProviders(() => useWarehouseOptions(), { fetch });

    await waitFor(() => {
      expect(result.current.entries).toHaveLength(warehouseFixtures.length);
    });

    expect(result.current.entries[0]).toEqual({
      value: '9701',
      label: WAREHOUSE_LABEL,
      isActive: true,
      warehouseTypeCode: 'SAMPLE_WH_TYPE_A',
    });
  });

  it('미사용까지 받아 오고 목록에 남긴다', async () => {
    const { fetch, urls } = warehousesFetch();
    const { result } = renderHookWithProviders(() => useWarehouseOptions(), { fetch });

    await waitFor(() => {
      expect(result.current.entries).toHaveLength(warehouseFixtures.length);
    });

    expect(urls[0]?.searchParams.get('includeInactive')).toBe('true');
    expect(result.current.entries.some((entry) => !entry.isActive)).toBe(true);
  });

  it('창고 유형 조건을 싣지 않는다', async () => {
    const { fetch, urls } = warehousesFetch();
    const { result } = renderHookWithProviders(() => useWarehouseOptions(), { fetch });

    await waitFor(() => {
      expect(result.current.entries).toHaveLength(warehouseFixtures.length);
    });

    expect(urls[0]?.searchParams.has('warehouseTypeCode')).toBe(false);
  });

  it('목록이 잘리면 그 사실을 낸다', async () => {
    const { fetch } = warehousesFetch({ total: 120 });
    const { result } = renderHookWithProviders(() => useWarehouseOptions(), { fetch });

    await waitFor(() => {
      expect(result.current.truncated).toBe(true);
    });
  });

  it('실패하면 실패로 앉고 복구 경로를 낸다', async () => {
    const fetch = createStubFetch([
      {
        match: (request) => new URL(request.url).pathname === WAREHOUSES_PATH,
        respond: () => jsonResponse({ message: '' }, { status: 500 }),
      },
    ]);
    const { result } = renderHookWithProviders(() => useWarehouseOptions(), { fetch });

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });

    expect(result.current.entries).toEqual([]);
    expect(typeof result.current.refetch).toBe('function');
  });
});

const itemPath = (itemId: number): string => `/mdm/items/${String(itemId)}`;
const ITEM_IDS = itemFixtures.map((item) => item.itemId);
const UOMS_PATH = '/mdm/uoms';
const LOTS_PATH = '/trace/lots';
const LOCATIONS_PATH = '/mdm/locations';

const recording = (
  routes: StubRoute[],
): { fetch: ReturnType<typeof createStubFetch>; urls: URL[] } => {
  const urls: URL[] = [];
  const stub = createStubFetch(routes);

  return {
    fetch: (request) => {
      urls.push(new URL(request.url));

      return stub(request);
    },
    urls,
  };
};

const listBody = (items: unknown[], total = items.length) => ({
  items,
  page: { page: 1, size: 50, total },
});

const route = (pathname: string, respond: StubRoute['respond']): StubRoute => ({
  match: (request) => new URL(request.url).pathname === pathname,
  respond,
});

const itemDetailRoutes = (status: Record<number, number> = {}): StubRoute[] =>
  itemFixtures.map((item) =>
    route(itemPath(item.itemId), () => {
      const failWith = status[item.itemId];

      return failWith === undefined
        ? jsonResponse({ item, editability: {} })
        : jsonResponse({ message: '' }, { status: failWith });
    }),
  );

describe('useItemNames · useUomOptions', () => {
  it('고르기 전에는 요청이 나가지 않는다', async () => {
    const { fetch, urls } = recording([
      ...itemDetailRoutes(),
      route(UOMS_PATH, () => jsonResponse(listBody(uomFixtures))),
    ]);
    const { result } = renderHookWithProviders(
      () => ({ items: useItemNames(ITEM_IDS, false), uoms: useUomOptions(false) }),
      { fetch },
    );

    await waitFor(() => {
      expect(result.current.uoms.isLoading).toBe(false);
    });

    expect(urls).toEqual([]);
    expect(result.current.items.isError).toBe(false);
  });

  it('「코드 · 이름」으로 풀고 번호마다 한 번씩만 부른다', async () => {
    const { fetch, urls } = recording([
      ...itemDetailRoutes(),
      route(UOMS_PATH, () => jsonResponse(listBody(uomFixtures))),
    ]);
    const { result } = renderHookWithProviders(
      () => ({ items: useItemNames([...ITEM_IDS, 9301, 9301], true), uoms: useUomOptions(true) }),
      { fetch },
    );

    await waitFor(() => {
      expect(result.current.items.of(9301)).toEqual({
        kind: 'named',
        label: 'SAMPLE-ITEM-01 · 합성 자재 가',
      });
    });

    await waitFor(() => {
      expect(result.current.items.of(9302)).toEqual({
        kind: 'named',
        label: 'SAMPLE-ITEM-02 · 합성 자재 나',
      });
    });
    expect(result.current.uoms.entries[0]?.label).toBe('SAMPLE-UOM-EA');

    expect(urls.filter((url) => url.pathname === itemPath(9301))).toHaveLength(1);
  });

  it('404는 알 수 없음이고 실패로 세지 않는다', async () => {
    const { fetch } = recording(itemDetailRoutes({ 9302: 404 }));
    const { result } = renderHookWithProviders(() => useItemNames(ITEM_IDS, true), { fetch });

    await waitFor(() => {
      expect(result.current.of(9302)).toEqual({ kind: 'unknown' });
    });

    expect(result.current.isError).toBe(false);
    expect(result.current.of(9301).kind).toBe('named');
  });

  it('못 받은 품목은 실패이고 그 줄만 실패다', async () => {
    const { fetch } = recording(itemDetailRoutes({ 9302: 500 }));
    const { result } = renderHookWithProviders(() => useItemNames(ITEM_IDS, true), { fetch });

    await waitFor(() => {
      expect(result.current.of(9302)).toEqual({ kind: 'failed' });
    });

    expect(result.current.isError).toBe(true);
    expect(result.current.of(9301).kind).toBe('named');
  });

  it('창고·단위·위치는 쪽 크기를 싣지 않는다', async () => {
    const { fetch, urls } = recording([
      route(WAREHOUSES_PATH, () => jsonResponse(listBody(warehouseFixtures))),
      route(UOMS_PATH, () => jsonResponse(listBody(uomFixtures))),
      route(LOCATIONS_PATH, () => jsonResponse(listBody(locationFixtures))),
    ]);
    const { result } = renderHookWithProviders(
      () => ({
        warehouses: useWarehouseOptions(),
        uoms: useUomOptions(true),
        locations: useLocationOptions(9701),
      }),
      { fetch },
    );

    await waitFor(() => {
      expect(result.current.warehouses.entries.length).toBeGreaterThan(0);
      expect(result.current.uoms.entries.length).toBeGreaterThan(0);
      expect(result.current.locations.entries.length).toBeGreaterThan(0);
    });

    expect(urls).toHaveLength(3);

    for (const url of urls) {
      expect(url.searchParams.has('size')).toBe(false);
    }
  });
});

describe('useLotOptions', () => {
  const lotsRoute = (): StubRoute =>
    route(LOTS_PATH, (request) => {
      const itemId = Number(new URL(request.url).searchParams.get('itemId'));

      return jsonResponse(listBody(lotFixturesByItem[itemId] ?? []));
    });

  it('고르기 전에는 요청이 나가지 않는다', async () => {
    const { fetch, urls } = recording([lotsRoute()]);
    const { result } = renderHookWithProviders(() => useLotOptions([9301], false), { fetch });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(urls).toEqual([]);
  });

  it('품목마다 한 번 부르고 중복 품목은 한 번만 부른다', async () => {
    const { fetch, urls } = recording([lotsRoute()]);
    const { result } = renderHookWithProviders(() => useLotOptions([9301, 9301, 9302], true), {
      fetch,
    });

    await waitFor(() => {
      expect(result.current.entries).toHaveLength(3);
    });

    expect(urls.map((url) => url.searchParams.get('itemId')).sort()).toEqual(['9301', '9302']);
  });

  it('쪽 크기를 싣는다', async () => {
    const { fetch, urls } = recording([lotsRoute()]);
    const { result } = renderHookWithProviders(() => useLotOptions([9301], true), { fetch });

    await waitFor(() => {
      expect(result.current.entries).toHaveLength(2);
    });

    expect(urls[0]?.searchParams.get('size')).toBe(String(LOT_PAGE_SIZE));
  });

  it('LOT 번호를 라벨로 내고 보류를 나른다', async () => {
    const { fetch } = recording([lotsRoute()]);
    const { result } = renderHookWithProviders(() => useLotOptions([9301], true), { fetch });

    await waitFor(() => {
      expect(result.current.entries).toHaveLength(2);
    });

    expect(result.current.entries[0]).toEqual({
      value: '9601',
      label: 'SAMPLE-LOT-0001',
      isActive: true,
      held: false,
    });
    expect(result.current.entries[1]?.held).toBe(true);
  });

  it('한 품목이 실패하면 전체가 실패다', async () => {
    const { fetch } = recording([
      route(LOTS_PATH, (request) =>
        new URL(request.url).searchParams.get('itemId') === '9302'
          ? jsonResponse({ message: '' }, { status: 500 })
          : jsonResponse(listBody(lotFixturesByItem[9301] ?? [])),
      ),
    ]);
    const { result } = renderHookWithProviders(() => useLotOptions([9301, 9302], true), { fetch });

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });
  });
});

describe('isLotHeld', () => {
  const lotSource = (overrides: Partial<LotReferenceSource> = {}): LotReferenceSource => ({
    entries: [
      { value: '9601', label: 'SAMPLE-LOT-0001', isActive: true, held: false },
      { value: '9602', label: 'SAMPLE-LOT-0002', isActive: true, held: true },
    ],
    isError: false,
    isLoading: false,
    truncated: false,
    ...overrides,
  });

  it('보류인 LOT만 참이다', () => {
    expect(isLotHeld(lotSource(), 9602)).toBe(true);
    expect(isLotHeld(lotSource(), 9601)).toBe(false);
  });

  it('못 풀었거나 번호가 없으면 표식을 내지 않는다', () => {
    expect(isLotHeld(lotSource({ isError: true }), 9602)).toBe(false);
    expect(isLotHeld(lotSource({ isLoading: true }), 9602)).toBe(false);
    expect(isLotHeld(lotSource(), null)).toBe(false);
    expect(isLotHeld(lotSource(), 9699)).toBe(false);
  });
});

describe('useLocationOptions', () => {
  const locationsRoute = (): StubRoute =>
    route(LOCATIONS_PATH, () => jsonResponse(listBody(locationFixtures)));

  it('창고가 없으면 요청이 나가지 않는다', async () => {
    const { fetch, urls } = recording([locationsRoute()]);
    const { result } = renderHookWithProviders(() => useLocationOptions(null), { fetch });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(urls).toEqual([]);
  });

  it('고른 전표의 창고로 조회하고 미사용까지 받아 온다', async () => {
    const { fetch, urls } = recording([locationsRoute()]);
    const { result } = renderHookWithProviders(() => useLocationOptions(9701), { fetch });

    await waitFor(() => {
      expect(result.current.entries).toHaveLength(locationFixtures.length);
    });

    expect(Object.fromEntries(urls[0]?.searchParams ?? [])).toEqual({
      warehouseId: '9701',
      includeInactive: 'true',
    });
    expect(result.current.entries[0]?.label).toBe('SAMPLE-LOC-01 · 합성 적치 가');
  });
});

const PARTNERS_PATH = '/mdm/partners';

const partnersRoute = (total?: number): StubRoute =>
  route(PARTNERS_PATH, (request) => {
    const narrowed = new URL(request.url).searchParams.has('roleTypeCode');
    const items = narrowed ? partnerFixtures.slice(0, 1) : partnerFixtures;

    return jsonResponse(listBody(items, total ?? items.length));
  });

describe('useDisposalPartnerOptions — 전환 두 방향', () => {
  it('역할 코드가 비면 요청이 나가지 않는다', async () => {
    const { fetch, urls } = recording([partnersRoute()]);
    const { result } = renderHookWithProviders(() => useDisposalPartnerOptions('', true), {
      fetch,
    });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(urls).toEqual([]);
    expect(result.current.entries).toEqual([]);
  });

  it('전표를 고르기 전에는 요청이 나가지 않는다', async () => {
    const { fetch, urls } = recording([partnersRoute()]);
    const { result } = renderHookWithProviders(
      () => useDisposalPartnerOptions(SAMPLE_PARTNER_ROLE, false),
      { fetch },
    );

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(urls).toEqual([]);
  });

  it('역할 코드를 채우면 그 값이 질의로 실려 나간다', async () => {
    const { fetch, urls } = recording([partnersRoute()]);
    const { result } = renderHookWithProviders(
      () => useDisposalPartnerOptions(SAMPLE_PARTNER_ROLE, true),
      { fetch },
    );

    await waitFor(() => {
      expect(result.current.entries.length).toBeGreaterThan(0);
    });

    expect(urls).toHaveLength(1);
    expect(urls[0]?.searchParams.get('roleTypeCode')).toBe(SAMPLE_PARTNER_ROLE);
    expect(result.current.entries).toHaveLength(1);
    expect(result.current.entries[0]).toEqual({
      value: '9561',
      label: PARTNER_LABEL,
      isActive: true,
    });
  });

  it('미사용 포함 조건을 싣지 않는다', async () => {
    const { fetch, urls } = recording([partnersRoute()]);
    const { result } = renderHookWithProviders(
      () => useDisposalPartnerOptions(SAMPLE_PARTNER_ROLE, true),
      { fetch },
    );

    await waitFor(() => {
      expect(result.current.entries.length).toBeGreaterThan(0);
    });

    expect(urls[0]?.searchParams.has('includeInactive')).toBe(false);
  });

  it('목록이 잘리면 그 사실을 낸다', async () => {
    const { fetch } = recording([partnersRoute(120)]);
    const { result } = renderHookWithProviders(
      () => useDisposalPartnerOptions(SAMPLE_PARTNER_ROLE, true),
      { fetch },
    );

    await waitFor(() => {
      expect(result.current.truncated).toBe(true);
    });
  });

  it('잘리지 않았으면 그렇게 낸다', async () => {
    const { fetch } = recording([partnersRoute()]);
    const { result } = renderHookWithProviders(
      () => useDisposalPartnerOptions(SAMPLE_PARTNER_ROLE, true),
      { fetch },
    );

    await waitFor(() => {
      expect(result.current.entries.length).toBeGreaterThan(0);
    });

    expect(result.current.truncated).toBe(false);
  });
});

describe('usePartnerNames — 좁히지 않는다', () => {
  it('가리키는 도착지가 없으면 요청이 나가지 않는다', async () => {
    const { fetch, urls } = recording([partnersRoute()]);
    const { result } = renderHookWithProviders(() => usePartnerNames(false), { fetch });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(urls).toEqual([]);
  });

  it('역할 코드를 싣지 않고 미사용까지 받아 온다', async () => {
    const { fetch, urls } = recording([partnersRoute()]);
    const { result } = renderHookWithProviders(() => usePartnerNames(true), { fetch });

    await waitFor(() => {
      expect(result.current.entries).toHaveLength(partnerFixtures.length);
    });

    expect(urls[0]?.searchParams.has('roleTypeCode')).toBe(false);
    expect(urls[0]?.searchParams.get('includeInactive')).toBe('true');
    expect(result.current.entries.some((entry) => !entry.isActive)).toBe(true);
  });

  it('「코드 · 이름」으로 풀고 번호를 담지 않는다', async () => {
    const { fetch } = recording([partnersRoute()]);
    const { result } = renderHookWithProviders(() => usePartnerNames(true), { fetch });

    await waitFor(() => {
      expect(result.current.entries).toHaveLength(partnerFixtures.length);
    });

    expect(result.current.entries[0]?.label).toBe(PARTNER_LABEL);
    expect(result.current.entries[0]?.label).not.toContain('9561');
  });

  it('선택지 조회와 다른 요청으로 나가고 목록도 다르다', async () => {
    const { fetch, urls } = recording([partnersRoute()]);
    const { result } = renderHookWithProviders(
      () => ({
        options: useDisposalPartnerOptions(SAMPLE_PARTNER_ROLE, true),
        names: usePartnerNames(true),
      }),
      { fetch },
    );

    await waitFor(() => {
      expect(result.current.options.entries.length).toBeGreaterThan(0);
      expect(result.current.names.entries.length).toBeGreaterThan(0);
    });

    expect(urls).toHaveLength(2);
    expect(urls.filter((url) => url.searchParams.has('roleTypeCode'))).toHaveLength(1);
    expect(result.current.options.entries).toHaveLength(1);
    expect(result.current.names.entries).toHaveLength(partnerFixtures.length);
  });
});

const aliasedLocationFetch = () =>
  createStubFetch([
    {
      match: (request) =>
        request.method === 'GET' && new URL(request.url).pathname === '/mdm/locations',
      respond: () =>
        jsonResponse({
          items: [
            {
              locationId: 9291,
              warehouseId: 9101,
              locationCode: 'SAMPLE-LOC-91',
              locationName: '합성 위치 별',
              aliasName: '합성 별칭',
              isActive: true,
            },
          ],
          page: { page: 1, size: 50, total: 1 },
        }),
    },
  ]);

describe('useLocationOptions — 위치 이름', () => {
  it('US2-4 별칭이 있으면 위치를 「코드 · 별칭」으로 보인다', async () => {
    const { result } = renderHookWithProviders(() => useLocationOptions(9101), {
      fetch: aliasedLocationFetch(),
    });

    await waitFor(() => {
      expect(result.current.entries[0]?.label).toBe('SAMPLE-LOC-91 · 합성 별칭');
    });
  });
});
