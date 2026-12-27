// @vitest-environment jsdom

import { waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  createStubFetch,
  itemTextsRoute,
  jsonResponse,
  renderHookWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import {
  itemFixtures,
  locationFixtures,
  lotFixtures,
  PARTNER_LABEL,
  partnerFixtures,
  SAMPLE_PARTNER_ROLE,
  uomFixtures,
  warehouseFixtures,
} from './fixtures';
import {
  useDisposalPartnerOptions,
  useItemNames,
  useLocationOptions,
  useLotOptions,
  usePartnerNames,
  useUomOptions,
  useWarehouseOptions,
} from './lookups';

const WAREHOUSES_PATH = '/mdm/warehouses';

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
});

const ITEM_TEXTS_PATH = '/mdm/item-texts';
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

describe('useItemNames · useUomOptions', () => {
  it('고르기 전에는 요청이 나가지 않는다', async () => {
    const { fetch, urls } = recording([
      itemTextsRoute((itemId) => itemFixtures.find((item) => item.itemId === itemId)),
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
      itemTextsRoute((itemId) => itemFixtures.find((item) => item.itemId === itemId)),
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

    expect(
      urls
        .filter((url) => url.pathname === ITEM_TEXTS_PATH)
        .map((url) => url.searchParams.get('itemIds')),
    ).toEqual(['9301,9302']);
  });
});

describe('useLotOptions', () => {
  const lotsRoute = (): StubRoute =>
    route(LOTS_PATH, (request) => {
      const lotIds = (new URL(request.url).searchParams.get('lotIds') ?? '').split(',');

      return jsonResponse(
        listBody(lotFixtures.filter((lot) => lotIds.includes(String(lot.lotId)))),
      );
    });

  it('고르기 전에는 요청이 나가지 않는다', async () => {
    const { fetch, urls } = recording([lotsRoute()]);
    const { result } = renderHookWithProviders(() => useLotOptions([9601], false), { fetch });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(urls).toEqual([]);
  });

  it('전표에 있는 LOT만 한 번에 묻는다', async () => {
    const { fetch, urls } = recording([lotsRoute()]);
    const { result } = renderHookWithProviders(() => useLotOptions([9602, 9603, 9602], true), {
      fetch,
    });

    await waitFor(() => {
      expect(result.current.entries).toHaveLength(2);
    });

    const batches = urls.filter((url) => url.pathname === LOTS_PATH);

    expect(batches.map((url) => url.searchParams.get('lotIds'))).toEqual(['9602,9603']);
    expect(batches[0]?.searchParams.has('itemId')).toBe(false);
    expect(result.current.entries.map((entry) => entry.held)).toEqual([true, false]);
  });

  it('찾지 못한 LOT 하나가 다른 LOT 이름을 막지 않는다', async () => {
    const { fetch } = recording([lotsRoute()]);
    const { result } = renderHookWithProviders(() => useLotOptions([9601, 9699], true), { fetch });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.entries.map((entry) => entry.value)).toEqual(['9601']);
    expect(result.current.isError).toBe(false);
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
      page: '1',
      size: '200',
    });
    expect(result.current.entries[0]?.label).toBe('합성 적치 가 (SAMPLE-LOC-01)');
  });

  it('위치가 한 쪽을 넘는 창고는 다음 쪽까지 읽어 뒤쪽 위치도 고를 수 있다', async () => {
    const PER_PAGE = 1;
    const { fetch, urls } = recording([
      route(LOCATIONS_PATH, (request) => {
        const page = Number(new URL(request.url).searchParams.get('page') ?? '1');

        return jsonResponse({
          items: locationFixtures.slice((page - 1) * PER_PAGE, page * PER_PAGE),
          page: { page, size: PER_PAGE, total: locationFixtures.length },
        });
      }),
    ]);
    const { result } = renderHookWithProviders(() => useLocationOptions(9701), { fetch });

    await waitFor(() => {
      expect(result.current.entries).toHaveLength(locationFixtures.length);
    });

    expect(urls.map((url) => url.searchParams.get('page'))).toEqual(
      locationFixtures.map((_, index) => String(index + 1)),
    );
    expect(result.current.truncated).toBe(false);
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
