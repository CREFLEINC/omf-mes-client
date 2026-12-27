import type { components } from '@omf-mes/api-client';
import {
  useQuery,
  type QueryClient,
  type UseQueryResult,
  useQueryClient,
} from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import { type Session, sessionKeys } from '../../patterns/session';
import { warehouseListQuery } from '../../patterns/warehouse-filter-bar';
import { runRequest } from '../../patterns/request';
import { CODE_GROUPS } from './code-options';
import type { Location, LocationItem, LookupEntry, LookupSources, WarehouseFilters } from './types';
import { SYSTEM_REISSUE_REASON_CODES } from '../../patterns/reissue-reasons';
import { localName } from '../../patterns/master-name';
import { fetchUomList } from '../../patterns/uom-list';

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

export const warehouseKeys = {
  all: ['warehouses'] as const,
  list: (filters: WarehouseFilters) => ['warehouses', 'list', filters] as const,
  detail: (warehouseId: number) => ['warehouses', 'detail', warehouseId] as const,
};

export const useInProcessWarehouses = (enabled: boolean): UseQueryResult<Warehouse[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: [...warehouseKeys.all, 'in-process'] as const,
    enabled,
    staleTime: 0,
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/mdm/warehouses', {
          params: { query: { warehouseTypeCode: 'IN_PROCESS', size: 200 } },
          signal,
        }),
      );
      return data.items;
    },
  });
};

export const warehouseDetailPath = (warehouseId: number): string =>
  `/mdm/warehouses/${String(warehouseId)}`;

export const useWarehouseList = (
  filters: WarehouseFilters,
  enabled = true,
): UseQueryResult<WarehouseListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: warehouseKeys.list(filters),
    enabled,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/mdm/warehouses', {
          params: {
            query: warehouseListQuery(filters),
          },
          signal,
        }),
      ),
  });
};

export const useWarehouseDetail = (
  warehouseId: number | null,
): UseQueryResult<WarehouseDetailResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: warehouseKeys.detail(warehouseId ?? 0),
    enabled: warehouseId !== null,
    queryFn: ({ signal }) => {
      if (warehouseId === null) {
        throw new Error('창고를 고르기 전에는 상세를 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/mdm/warehouses/{warehouseId}', { params: { path: { warehouseId } }, signal }),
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

const LAYOUT_KEY = ['warehouse-layout', 'layout'] as const;
const LAYOUT_LOCATIONS_KEY = ['warehouse-layout', 'locations'] as const;
const LAYOUT_WAREHOUSE_LOOKUPS_KEY = ['warehouse-layout-lookups'] as const;

export const LOCATION_WRITE_KEYS = [locationKeys.all, LAYOUT_KEY, LAYOUT_LOCATIONS_KEY] as const;
export const WAREHOUSE_WRITE_KEYS = [warehouseKeys.all, LAYOUT_WAREHOUSE_LOOKUPS_KEY] as const;

export const invalidateLayoutAfterLocationWrite = (queryClient: QueryClient): void => {
  void queryClient.invalidateQueries({ queryKey: LAYOUT_KEY });
  void queryClient.invalidateQueries({ queryKey: LAYOUT_LOCATIONS_KEY });
};

export const warehouseStockKeys = {
  summary: (warehouseId: number) => ['warehouse-location', 'stock-summary', warehouseId] as const,
  byLocation: (warehouseId: number) =>
    ['warehouse-location', 'stock-by-location', warehouseId] as const,
};

export type StockLocations = { known: true; locationIds: ReadonlySet<number> } | { known: false };

const UNKNOWN_STOCK: StockLocations = { known: false };

export const useZoneStockLocations = (warehouseId: number, enabled: boolean): StockLocations => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: warehouseStockKeys.byLocation(warehouseId),
    enabled,
    staleTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const result = await fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/inventory/balances', {
            params: { query: { warehouseId, groupBy: 'LOCATION', page, size } },
            signal,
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
    queryFn: async ({ signal }) => {
      if (warehouseId === null) {
        throw new Error('창고를 고르기 전에는 재고를 조회하지 않습니다.');
      }
      const page = await runRequest(() =>
        client.GET('/inventory/balances', { params: { query: { warehouseId, size: 1 } }, signal }),
      );
      return page.summary;
    },
  });
};

export const locationDetailPath = (locationId: number): string =>
  `/mdm/locations/${String(locationId)}`;

const LOCATION_MAX_PAGES = 100;

export const useLocationList = (
  warehouseId: number | null,
  q: string,
): UseQueryResult<LocationListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: locationKeys.list(warehouseId ?? 0, q),
    enabled: warehouseId !== null,
    queryFn: async ({ signal }) => {
      if (warehouseId === null) {
        throw new Error('창고를 고르기 전에는 Location을 조회하지 않습니다.');
      }

      const pageSize = 200;
      const items: Location[] = [];
      let pageNumber = 1;
      let total = 0;
      let totalPages = 1;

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
            signal,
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

export const useLocationDetail = (
  locationId: number | null,
): UseQueryResult<LocationDetailResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: locationKeys.detail(locationId ?? 0),
    enabled: locationId !== null,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: ({ signal }) => {
      if (locationId === null) {
        throw new Error('편집할 Location을 고르기 전에는 상세를 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/mdm/locations/{locationId}', { params: { path: { locationId } }, signal }),
      );
    },
  });
};

export const useLocationItems = (locationId: number | null): UseQueryResult<LocationItem[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: locationKeys.items(locationId ?? 0),
    enabled: locationId !== null,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: async ({ signal }) => {
      if (locationId === null) {
        throw new Error('위치를 고르기 전에는 지정 품목을 조회하지 않습니다.');
      }

      const result = await runRequest(() =>
        client.GET('/mdm/locations/{locationId}/items', {
          params: { path: { locationId } },
          signal,
        }),
      );
      return result.items;
    },
  });
};

export const isTruncated = (page: PageMeta, shown: number): boolean => page.total > shown;

const isListTruncated = (data: { items: unknown[]; page: PageMeta } | undefined): boolean =>
  data !== undefined && isTruncated(data.page, data.items.length);

export const lookupKeys = {
  all: ['lookups'] as const,
  list: (resource: string) => ['lookups', resource] as const,
};

export interface LookupResult {
  sources: LookupSources;
  truncated: boolean;
  isError: boolean;
  isLoading: boolean;
}

const EMPTY_ENTRIES: LookupEntry[] = [];

export const usePlantRows = (): UseQueryResult<components['schemas']['Plant'][]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: lookupKeys.list('plants'),
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/mdm/plants', { params: { query: { includeInactive: true } }, signal }),
      ),
    select: (data) => data.items,
  });
};

export const useLookupOptions = (): LookupResult => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();

  const plants = useQuery({
    queryKey: lookupKeys.list('plants'),
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/mdm/plants', { params: { query: { includeInactive: true } }, signal }),
      ),
  });

  const businessUnits = useQuery({
    queryKey: lookupKeys.list('business-units'),
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/mdm/business-units', { params: { query: { includeInactive: true } }, signal }),
      ),
  });

  const uoms = useQuery({
    queryKey: lookupKeys.list('uoms'),
    queryFn: () => fetchUomList(queryClient, client),
  });

  const useCodeGroup = (codeGroupCode: string) =>
    useQuery({
      queryKey: lookupKeys.list(`code-values:${codeGroupCode}`),
      queryFn: ({ signal }) =>
        runRequest(() =>
          client.GET('/mdm/code-values', {
            params: { query: { codeGroupCode, includeInactive: true, page: 1, size: 200 } },
            signal,
          }),
        ),
    });

  const warehouseTypes = useCodeGroup(CODE_GROUPS.warehouseType);
  const reissueReasons = useCodeGroup(CODE_GROUPS.reissueReason);

  const codeSource = (query: typeof warehouseTypes) => ({
    entries:
      query.data?.items.map((item) => ({
        value: item.code,
        label: item.codeName.trim() === '' ? item.code : localName(item.codeName, item.nameVi),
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

export const locationLabelKeys = {
  all: ['location-labels'] as const,
  of: (locationId: number) => ['location-labels', locationId] as const,
};

export const useLatestLocationLabel = (
  locationId: number,
): UseQueryResult<DocumentIssue | null> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: locationLabelKeys.of(locationId),
    queryFn: async ({ signal }) => {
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
          signal,
        }),
      );
      return result.items.reduce<DocumentIssue | null>(
        (latest, issue) => (latest === null || issue.issueSeq > latest.issueSeq ? issue : latest),
        null,
      );
    },
  });
};

const LOCATION_WRITE_PERMISSION = 'W-06-07';

export const useCanWriteLocations = (): boolean => {
  const session = useQuery<Session | null>({ queryKey: sessionKeys.current, enabled: false });
  const permissions = session.data?.permissions;
  return permissions === undefined || permissions.includes(LOCATION_WRITE_PERMISSION);
};

const LAYOUT_EDIT_PERMISSION = 'W-CO-08';

export const useCanEditLayout = (): boolean => {
  const session = useQuery<Session | null>({ queryKey: sessionKeys.current, enabled: false });
  const permissions = session.data?.permissions;
  return permissions === undefined || permissions.includes(LAYOUT_EDIT_PERMISSION);
};
