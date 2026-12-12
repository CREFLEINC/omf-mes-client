import type { components } from '@omf-mes/api-client';
import { skipToken, useQuery, type QueryClient, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import { type Session, sessionKeys } from '../../patterns/session';
import { warehouseListQuery } from '../../patterns/warehouse-filter-bar';
import { runRequest } from '../../patterns/request';
import { CODE_GROUPS } from './code-options';
import type { Location, LocationItem, LookupEntry, LookupSources, WarehouseFilters } from './types';
import { SYSTEM_REISSUE_REASON_CODES } from '../../patterns/reissue-reasons';

type PageMeta = components['schemas']['PageMeta'];
type Warehouse = components['schemas']['Warehouse'];
type WarehouseDetailResponse = components['schemas']['WarehouseDetailResponse'];
type LocationDetailResponse = components['schemas']['LocationDetailResponse'];

export interface WarehouseListResponse {
  items: Warehouse[];
  page: PageMeta;
}

export interface LocationListResponse {
  items: Location[];
  page: PageMeta;
}

/**
 * 이 화면이 쓰는 캐시 키. 무효화 범위를 한 곳에서 읽을 수 있게 모아 둔다.
 * all을 무효화하면 목록과 상세가 함께 다시 조회된다.
 */
export const warehouseKeys = {
  all: ['warehouses'] as const,
  list: (filters: WarehouseFilters) => ['warehouses', 'list', filters] as const,
  detail: (warehouseId: number) => ['warehouses', 'detail', warehouseId] as const,
};

/** ETag가 보관된 경로. 쓰기의 If-Match는 언제나 이 경로에서 꺼낸다(사용 중지도 마찬가지다). */
/** 「+ 창고」 창이 보는 재공창고 — 고른 공장에 이미 있으면 [추가]를 막는다. 창을 열었을 때만 묻는다. */
export const useInProcessWarehouses = (enabled: boolean): UseQueryResult<Warehouse[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: [...warehouseKeys.all, 'in-process'] as const,
    enabled,
    staleTime: 0,
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/mdm/warehouses', {
          params: { query: { warehouseTypeCode: 'IN_PROCESS', size: 200 } },
        }),
      );
      return data.items;
    },
  });
};

export const warehouseDetailPath = (warehouseId: number): string =>
  `/mdm/warehouses/${String(warehouseId)}`;

/**
 * 창고 목록. 조건은 서버로 보낸다 — 클라이언트에서 거르면 서버가 자른 뒤의 결과만 걸러진다.
 * size는 보내지 않고 서버 기본값을 따른다. 잘림은 page.total로 드러내 안내한다.
 */
export const useWarehouseList = (
  filters: WarehouseFilters,
  enabled = true,
): UseQueryResult<WarehouseListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: warehouseKeys.list(filters),
    enabled,
    queryFn: () =>
      runRequest(() =>
        client.GET('/mdm/warehouses', {
          params: {
            /* 조건 → 질의는 조건 상자와 한 벌(`patterns/warehouse-filter-bar`) — 창고 배치도도 같은 질의를 보낸다. */
            query: warehouseListQuery(filters),
          },
        }),
      ),
  });
};

/**
 * 창고 상세. ETag와 코드 편집 가능 여부가 이 응답으로 온다 —
 * 목록 행만으로는 저장을 시작할 수 없다.
 */
export const useWarehouseDetail = (
  warehouseId: number | null,
): UseQueryResult<WarehouseDetailResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: warehouseKeys.detail(warehouseId ?? 0),
    enabled: warehouseId !== null,
    queryFn: () => {
      if (warehouseId === null) {
        throw new Error('창고를 고르기 전에는 상세를 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/mdm/warehouses/{warehouseId}', { params: { path: { warehouseId } } }),
      );
    },
  });
};

export const locationKeys = {
  all: ['locations'] as const,
  list: (warehouseId: number, q: string) => ['locations', 'list', warehouseId, q] as const,
  detail: (locationId: number) => ['locations', 'detail', locationId] as const,
  items: (locationId: number) => ['locations', 'items', locationId] as const,
};

/*
 * 창고 배치도 화면이 같은 창고 · 위치를 제 키로 들고 있다 — 이 화면에서 쓰면 함께 무효화한다(omf-all-around#388).
 * 화면끼리 모듈을 가져오지 않으므로 키 뿌리를 글자 그대로 둔다.
 * 소유: screens/warehouse-layout/queries.ts `layoutKeys` · screens/warehouse-layout/lookups.ts `lookupKeys`
 */
const LAYOUT_KEY = ['warehouse-layout', 'layout'] as const;
const LAYOUT_LOCATIONS_KEY = ['warehouse-layout', 'locations'] as const;
const LAYOUT_WAREHOUSE_LOOKUPS_KEY = ['warehouse-layout-lookups'] as const;

/** 위치를 쓴 뒤 무효화할 키 — 이 화면 위치 + 배치도의 배치 · 위치 목록. */
export const LOCATION_WRITE_KEYS = [locationKeys.all, LAYOUT_KEY, LAYOUT_LOCATIONS_KEY] as const;
/** 창고를 쓴 뒤 무효화할 키 — 이 화면 창고 + 배치도의 창고 선택지. */
export const WAREHOUSE_WRITE_KEYS = [warehouseKeys.all, LAYOUT_WAREHOUSE_LOOKUPS_KEY] as const;

/** 쓰기 훅 밖(직접 부르는 쓰기)에서 위치 쓰기 뒤 배치도 캐시를 무효화한다(omf-all-around#388). */
export const invalidateLayoutAfterLocationWrite = (queryClient: QueryClient): void => {
  void queryClient.invalidateQueries({ queryKey: LAYOUT_KEY });
  void queryClient.invalidateQueries({ queryKey: LAYOUT_LOCATIONS_KEY });
};

/** 창고를 끄기 전 남은 재고 — 다른 화면의 재고 조회와 열쇠가 겹치지 않게 이 화면 이름을 앞에 둔다. */
export const warehouseStockKeys = {
  summary: (warehouseId: number) => ['warehouse-location', 'stock-summary', warehouseId] as const,
  byLocation: (warehouseId: number) =>
    ['warehouse-location', 'stock-by-location', warehouseId] as const,
};

/** 재고가 있는 위치 — 알면 그 id 들, 권한이 없거나 실패했으면 「모름」. */
export type StockLocations = { known: true; locationIds: ReadonlySet<number> } | { known: false };

const UNKNOWN_STOCK: StockLocations = { known: false };

/**
 * 일괄 생성 창이 구역 자체 재고를 미리 막을 때 쓴다(#267 · research R-1). 창을 열 때만 위치별(`groupBy=LOCATION`)로 한 번
 * 묻는다 — 0 재고 줄은 서버가 빼고 준다. W-06-07 에는 이 조회 권한이 없어 403 이 올 수 있다: 그때와 실패는 「모름」으로
 * 미리 막지 않고, 서버 거부(`STATE_LOCKED`)를 그 구역의 실패로 보인다(창고 사용 중지 확인 창과 같은 방식).
 */
export const useZoneStockLocations = (warehouseId: number, enabled: boolean): StockLocations => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: warehouseStockKeys.byLocation(warehouseId),
    enabled,
    staleTime: 0,
    retry: false,
    queryFn: async () => {
      const result = await fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/inventory/balances', {
            params: { query: { warehouseId, groupBy: 'LOCATION', page, size } },
          }),
        ),
      );
      return new Set(
        result.items.flatMap((row) =>
          row.locationId === null || row.locationId === undefined ? [] : [row.locationId],
        ),
      );
    },
  });

  return query.data === undefined ? UNKNOWN_STOCK : { known: true, locationIds: query.data };
};

/**
 * 창고의 남은 재고 합계(품목 수 · LOT 수 · 보유 …) — 사용 중지 확인 창을 열 때만 묻는다. 한 줄만 받아 `summary` 만
 * 쓴다(0 인 잔액은 서버가 빼고 센다). 열 때마다 새로 묻고, 권한 없음(403)은 다시 묻지 않는다.
 */
export const useWarehouseStockSummary = (
  warehouseId: number | null,
  enabled: boolean,
): UseQueryResult<components['schemas']['InventoryBalanceSummary']> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: warehouseStockKeys.summary(warehouseId ?? 0),
    enabled: enabled && warehouseId !== null,
    staleTime: 0,
    retry: false,
    queryFn: async () => {
      if (warehouseId === null) {
        throw new Error('창고를 고르기 전에는 재고를 조회하지 않습니다.');
      }
      const page = await runRequest(() =>
        client.GET('/inventory/balances', { params: { query: { warehouseId, size: 1 } } }),
      );
      return page.summary;
    },
  });
};

/** ETag가 보관된 경로. Location 수정의 If-Match는 여기서 꺼낸다. */
export const locationDetailPath = (locationId: number): string =>
  `/mdm/locations/${String(locationId)}`;

/** 위치 목록을 받는 쪽 수 상한(200 × 100 = 2만 개) — 서버 총계가 어긋나도 끝없이 부르지 않게(성능 점검 상-4). */
const LOCATION_MAX_PAGES = 100;

/** Location 목록. 계약이 warehouseId를 필수로 두므로 창고를 고르기 전에는 조회하지 않는다. */
export const useLocationList = (
  warehouseId: number | null,
  q: string,
): UseQueryResult<LocationListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: locationKeys.list(warehouseId ?? 0, q),
    enabled: warehouseId !== null,
    queryFn: async () => {
      if (warehouseId === null) {
        throw new Error('창고를 고르기 전에는 Location을 조회하지 않습니다.');
      }

      const pageSize = 200;
      const items: Location[] = [];
      let pageNumber = 1;
      let total = 0;
      let totalPages = 1;

      /*
       * 계층 편집은 부모와 자식이 모두 있어야 정확하다. 첫 페이지만 그린 뒤 경고하는 방식은
       * 201번째 노드를 영원히 관리할 수 없게 하므로, 검색 결과의 모든 페이지를 모은다.
       */
      do {
        const page = await runRequest(() =>
          client.GET('/mdm/locations', {
            params: {
              query: {
                warehouseId,
                ...(q === '' ? {} : { q }),
                includeInactive: true,
                page: pageNumber,
                size: pageSize,
              },
            },
          }),
        );
        items.push(...page.items);
        total = page.page.total;
        totalPages = Math.max(1, Math.ceil(total / Math.max(1, page.page.size)));

        if (page.items.length === 0) break;
        pageNumber += 1;
      } while (pageNumber <= Math.min(totalPages, LOCATION_MAX_PAGES));

      return {
        items,
        page: { page: 1, size: items.length, total },
      };
    },
  });
};

/**
 * Location 상세. 화면은 목록만 조회하므로 잠금 토큰과 코드 편집 가능 여부가 없다 —
 * 편집 다이얼로그를 열 때 이것을 실행해 둘을 확보한다. 초기값은 목록 행에서 온다.
 */
export const useLocationDetail = (
  locationId: number | null,
): UseQueryResult<LocationDetailResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: locationKeys.detail(locationId ?? 0),
    enabled: locationId !== null,
    /* 편집 중 백그라운드 갱신으로 폼과 ETag 기준시점이 갈리지 않게 한다. 충돌 때 명시적으로 갱신한다. */
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: () => {
      if (locationId === null) {
        throw new Error('편집할 Location을 고르기 전에는 상세를 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/mdm/locations/{locationId}', { params: { path: { locationId } } }),
      );
    },
  });
};

/**
 * 위치의 지정 품목(서버 위치 ⑤). 빈 목록이면 품목 무관이다. 수정 창의 맨 아래 위치에서만 부른다 — 제한은 그 위치에만
 * 걸리고 하위로 물려주지 않는다. 고치는 동안 다시 받아 고친 목록이 덮이지 않게 상세와 같이 창 포커스 갱신을 끈다.
 */
export const useLocationItems = (locationId: number | null): UseQueryResult<LocationItem[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: locationKeys.items(locationId ?? 0),
    enabled: locationId !== null,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: async () => {
      if (locationId === null) {
        throw new Error('위치를 고르기 전에는 지정 품목을 조회하지 않습니다.');
      }

      const result = await runRequest(() =>
        client.GET('/mdm/locations/{locationId}/items', { params: { path: { locationId } } }),
      );
      return result.items;
    },
  });
};

/** 받은 건수가 전체보다 적으면 목록이 잘린 것이다. */
export const isTruncated = (page: PageMeta, shown: number): boolean => page.total > shown;

const isListTruncated = (data: { items: unknown[]; page: PageMeta } | undefined): boolean =>
  data !== undefined && isTruncated(data.page, data.items.length);

export const lookupKeys = {
  all: ['lookups'] as const,
  list: (resource: string) => ['lookups', resource] as const,
};

export interface LookupResult {
  sources: LookupSources;
  /** 어느 선택 목록이라도 잘렸으면 참. 고를 수 없는 값이 생겼다는 뜻이다. */
  truncated: boolean;
  /** 어느 선택 목록이라도 실패했으면 참. 실패를 삼키면 선택칸이 이유 없이 비어 보인다. */
  isError: boolean;
  isLoading: boolean;
}

const EMPTY_ENTRIES: LookupEntry[] = [];

/**
 * 선택 목록 4종. includeInactive=true로 한 번 받아 두고 화면이 표시 규칙을 정한다 —
 * 기본 조회는 사용 중인 것만 내려주므로, 미사용 값을 참조하는 창고를 열면 선택칸이 비어 보인다.
 */
/** 공장 원본(코드 · 사업부 포함). 선택 목록과 같은 캐시를 쓴다 — 한 번만 받는다. */
export const usePlantRows = (): UseQueryResult<components['schemas']['Plant'][]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: lookupKeys.list('plants'),
    queryFn: () =>
      runRequest(() => client.GET('/mdm/plants', { params: { query: { includeInactive: true } } })),
    select: (data) => data.items,
  });
};

export const useLookupOptions = (): LookupResult => {
  const { client } = useApiClient();

  const plants = useQuery({
    queryKey: lookupKeys.list('plants'),
    queryFn: () =>
      runRequest(() => client.GET('/mdm/plants', { params: { query: { includeInactive: true } } })),
  });

  const businessUnits = useQuery({
    queryKey: lookupKeys.list('business-units'),
    queryFn: () =>
      runRequest(() =>
        client.GET('/mdm/business-units', { params: { query: { includeInactive: true } } }),
      ),
  });

  /*
   * 위치 칸에서 수용 단위가 빠져(사용자 지시 2026-10-29) 이 화면은 단위를 쓰지 않는다. 단위 공유 캐시 시험(#1240)이
   * 이 훅으로 창고 화면을 거치므로 그 시험을 고칠 때 함께 걷는다.
   */
  const uoms = useQuery({
    queryKey: lookupKeys.list('uoms'),
    queryFn: () =>
      runRequest(() => client.GET('/mdm/uoms', { params: { query: { includeInactive: true } } })),
  });

  const useCodeGroup = (codeGroupCode: string) =>
    useQuery({
      queryKey: lookupKeys.list(`code-values:${codeGroupCode}`),
      queryFn: () =>
        runRequest(() =>
          client.GET('/mdm/code-values', {
            params: { query: { codeGroupCode, includeInactive: true, page: 1, size: 200 } },
          }),
        ),
    });

  const warehouseTypes = useCodeGroup(CODE_GROUPS.warehouseType);
  const reissueReasons = useCodeGroup(CODE_GROUPS.reissueReason);

  const codeSource = (query: typeof warehouseTypes) => ({
    entries:
      query.data?.items.map((item) => ({
        value: item.code,
        label: item.codeName.trim() === '' ? item.code : item.codeName,
        isActive: item.isActive,
      })) ?? EMPTY_ENTRIES,
    isError: query.isError,
    isLoading: query.isPending,
  });

  return {
    sources: {
      plants: {
        entries:
          plants.data?.items.map((item) => ({
            value: String(item.plantId),
            label: item.plantName,
            isActive: item.isActive,
          })) ?? EMPTY_ENTRIES,
        isError: plants.isError,
        isLoading: plants.isPending,
      },
      businessUnits: {
        entries:
          businessUnits.data?.items.map((item) => ({
            value: String(item.businessUnitId),
            label: item.businessUnitName,
            isActive: item.isActive,
          })) ?? EMPTY_ENTRIES,
        isError: businessUnits.isError,
        isLoading: businessUnits.isPending,
      },
      uoms: {
        entries:
          uoms.data?.items.map((item) => ({
            value: String(item.uomId),
            label: item.uomCode,
            isActive: item.isActive,
          })) ?? EMPTY_ENTRIES,
        isError: uoms.isError,
        isLoading: uoms.isPending,
      },
      warehouseTypes: codeSource(warehouseTypes),
      /* 서버만 쓰는 사유(`LOT_SPLIT`)는 사람이 고르지 않는다(피처 013). */
      reissueReasons: {
        ...codeSource(reissueReasons),
        entries: codeSource(reissueReasons).entries.filter(
          (entry) => !SYSTEM_REISSUE_REASON_CODES.has(entry.value),
        ),
      },
    },
    truncated:
      isListTruncated(plants.data) ||
      isListTruncated(businessUnits.data) ||
      isListTruncated(uoms.data) ||
      isListTruncated(warehouseTypes.data) ||
      isListTruncated(reissueReasons.data),
    isError:
      plants.isError ||
      businessUnits.isError ||
      uoms.isError ||
      warehouseTypes.isError ||
      reissueReasons.isError,
    isLoading:
      plants.isPending ||
      businessUnits.isPending ||
      uoms.isPending ||
      warehouseTypes.isPending ||
      reissueReasons.isPending,
  };
};

type DocumentIssue = components['schemas']['DocumentIssue'];

/** 위치 라벨 발행 기록의 캐시 키 — 발행 · 재발행 뒤 이것만 다시 받는다. */
export const locationLabelKeys = {
  all: ['location-labels'] as const,
  of: (locationId: number) => ['location-labels', locationId] as const,
};

/**
 * 위치 하나의 라벨 발행 기록 중 마지막 회차. 없으면 null — 아직 발행하지 않은 위치다.
 * 한 위치의 회차는 많아야 몇 장이라 한 쪽(50건)만 받는다.
 */
export const useLatestLocationLabel = (
  locationId: number,
): UseQueryResult<DocumentIssue | null> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: locationLabelKeys.of(locationId),
    queryFn: async () => {
      const result = await runRequest(() =>
        client.GET('/app/document-issues', {
          params: {
            query: {
              documentTypeCode: 'LOCATION_LABEL',
              targetTypeCode: 'LOCATION',
              targetId: locationId,
              page: 1,
              size: 50,
            },
          },
        }),
      );
      return result.items.reduce<DocumentIssue | null>(
        (latest, issue) => (latest === null || issue.issueSeq > latest.issueSeq ? issue : latest),
        null,
      );
    },
  });
};

/** 위치 만들기 · 고치기 화면 권한(#267) — 일괄 생성 단추 · 별칭 연필을 세운다. */
const LOCATION_WRITE_PERMISSION = 'W-06-07';

/**
 * 세션 권한에 W-06-07 이 있는가. 세션 칸을 읽기만 한다(`skipToken` — 묻는 일은 `SessionProvider` 가 맡는다). 세션이나
 * 권한 목록을 아직 모르면 세운다 — 막는 것은 서버다(창고 배치도 · 입고 일정 화면과 같은 관용구).
 */
export const useCanWriteLocations = (): boolean => {
  const session = useQuery<Session | null>({ queryKey: sessionKeys.current, queryFn: skipToken });
  const permissions = session.data?.permissions;
  return permissions === undefined || permissions.includes(LOCATION_WRITE_PERMISSION);
};

/** 창고 배치도 수정 권한(W-CO-08) — Location 표의 「배치도」 아이콘은 이 권한이 있을 때만(사용자 지시 2026-11-24). */
const LAYOUT_EDIT_PERMISSION = 'W-CO-08';

export const useCanEditLayout = (): boolean => {
  const session = useQuery<Session | null>({ queryKey: sessionKeys.current, queryFn: skipToken });
  const permissions = session.data?.permissions;
  return permissions === undefined || permissions.includes(LAYOUT_EDIT_PERMISSION);
};
