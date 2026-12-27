import { getLocation, type components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueries, useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useCurrentPlantFilter } from '../../patterns/master-data-plant';
import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import { locationOptionLabel } from '../../patterns/location-label';
import { runRequest } from '../../patterns/request';
import { SYSTEM_LOCATION_ROLE } from '../../patterns/system-location';
import type {
  ReplenishmentArrival,
  ReplenishmentHistoryRow,
  ReplenishmentItem,
  ReplenishmentRun,
  ReplenishmentSettings,
} from './api-types';
import {
  toArrivalQuery,
  toItemQuery,
  toRequestQuery,
  type ArrivalFilters,
  type ItemFilters,
  type RequestFilters,
} from './filters';
import {
  toDetailView,
  toRequestView,
  type ReplenishmentDetailView,
  type ReplenishmentRequestView,
} from './types';
import { localName } from '../../patterns/master-name';

type Plant = components['schemas']['Plant'];
type PageMeta = components['schemas']['PageMeta'];
type HistoryItem = components['schemas']['MaterialIssueRequestHistoryItem'];

export const PAGE_SIZE = 100;

export const replenishmentKeys = {
  all: ['production-warehouse-replenishment'] as const,
  plants: ['production-warehouse-replenishment', 'plants'] as const,
  settings: (plantId: number) =>
    ['production-warehouse-replenishment', 'settings', plantId] as const,
  warehouses: (plantId: number) =>
    ['production-warehouse-replenishment', 'warehouses', plantId] as const,
  plannedStock: (plantId: number, warehouseId: string) =>
    ['production-warehouse-replenishment', 'planned-stock', plantId, warehouseId] as const,
  managed: (plantId: number, warehouseId: number) =>
    ['production-warehouse-replenishment', 'managed', plantId, warehouseId] as const,
  plantManaged: (plantId: number) =>
    ['production-warehouse-replenishment', 'plant-managed', plantId] as const,
  items: (plantId: number, filters: ItemFilters, page: number, size: number = PAGE_SIZE) =>
    ['production-warehouse-replenishment', 'items', plantId, filters, page, size] as const,
  requests: (plantId: number, filters: RequestFilters, page: number, size: number = PAGE_SIZE) =>
    ['production-warehouse-replenishment', 'requests', plantId, filters, page, size] as const,
  arrivals: (plantId: number, filters: ArrivalFilters, page: number, size: number = PAGE_SIZE) =>
    ['production-warehouse-replenishment', 'arrivals', plantId, filters, page, size] as const,
  varianceReasons: ['production-warehouse-replenishment', 'variance-reasons'] as const,
  location: (locationId: number) =>
    ['production-warehouse-replenishment', 'location', locationId] as const,
  runs: (plantId: number, from: string) =>
    ['production-warehouse-replenishment', 'runs', plantId, from] as const,
  detail: (id: number) => ['production-warehouse-replenishment', 'detail', id] as const,
  history: (id: number) => ['production-warehouse-replenishment', 'history', id] as const,
  warehouseHistory: (warehouseId: number) =>
    ['production-warehouse-replenishment', 'warehouse-history', warehouseId] as const,
  closeReasons: ['production-warehouse-replenishment', 'close-reasons'] as const,
};

export const usePlants = (): UseQueryResult<Plant[]> => {
  const { client } = useApiClient();
  const inCurrentPlant = useCurrentPlantFilter();
  return useQuery({
    queryKey: replenishmentKeys.plants,
    queryFn: async ({ signal }) =>
      (
        await fetchAllPages((page, size) =>
          runRequest(() =>
            client.GET('/mdm/plants', { params: { query: { page, size } }, signal }),
          ),
        )
      ).items,
    select: (plants) =>
      plants
        .filter((plant) => plant.isActive && inCurrentPlant(plant.plantId))
        .sort((left, right) => left.plantCode.localeCompare(right.plantCode)),
  });
};

export const useSettings = (plantId: number | null): UseQueryResult<ReplenishmentSettings> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: replenishmentKeys.settings(plantId ?? 0),
    enabled: plantId !== null,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/logistics/replenishment-settings', {
          params: { query: { plantId: plantId ?? 0 } },
          signal,
        }),
      ),
  });
};

export interface Option {
  value: string;
  label: string;
}

export interface WarehouseOption extends Option {
  code: string;
  typeCode: string;
  isDefect: boolean;
}

export const useWarehouses = (plantId: number | null): UseQueryResult<WarehouseOption[]> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: replenishmentKeys.warehouses(plantId ?? 0),
    enabled: plantId !== null,
    queryFn: async ({ signal }) =>
      (
        await fetchAllPages((page, size) =>
          runRequest(() =>
            client.GET('/mdm/warehouses', {
              params: { query: { plantId: plantId ?? 0, includeInactive: false, page, size } },
              signal,
            }),
          ),
        )
      ).items
        .filter((warehouse) => warehouse.plantId === plantId && warehouse.isActive)
        .map((warehouse) => ({
          value: String(warehouse.warehouseId),
          label: `${warehouse.warehouseCode} ${warehouse.warehouseName}`,
          code: warehouse.warehouseCode,
          typeCode: warehouse.warehouseTypeCode,
          isDefect: warehouse.isDefect,
        })),
  });
};

export const sourceOptions = (
  warehouses: readonly WarehouseOption[],
  productionWarehouseId: string,
): Option[] =>
  warehouses
    .filter((warehouse) => !warehouse.isDefect && warehouse.value !== productionWarehouseId)
    .map(({ value, label }) => ({ value, label }));

export const materialSourceOptions = (warehouses: readonly WarehouseOption[]): Option[] =>
  warehouses
    .filter((warehouse) => warehouse.typeCode === 'MATERIAL' && !warehouse.isDefect)
    .map(({ value, code }) => ({ value, label: code }));

export interface StockFigures {
  available: number;
  planned: number;
  free: number;
}

export interface StockLookup {
  figures: ReadonlyMap<string, StockFigures>;
  loaded: ReadonlySet<string>;
}

const ZERO: StockFigures = { available: 0, planned: 0, free: 0 };

export const usePlannedStock = (
  plantId: number | null,
  warehouseIds: readonly string[],
): StockLookup => {
  const { client } = useApiClient();
  const ids = [...new Set(warehouseIds.filter((id) => id !== ''))].sort();
  const results = useQueries({
    queries: ids.map((warehouseId) => ({
      queryKey: replenishmentKeys.plannedStock(plantId ?? 0, warehouseId),
      enabled: plantId !== null,
      queryFn: async ({ signal }) =>
        (
          await runRequest(() =>
            client.GET('/logistics/material-issue-requests/planned-stock', {
              params: {
                query: {
                  plantId: plantId ?? 0,
                  sourceWarehouseId: Number(warehouseId),
                  includeUnplanned: true,
                },
              },
              signal,
            }),
          )
        ).items,
    })),
  });
  const figures = new Map<string, StockFigures>();
  const loaded = new Set<string>();
  ids.forEach((warehouseId, index) => {
    const rows = results[index]?.data;
    if (rows === undefined) return;
    loaded.add(warehouseId);
    for (const row of rows) {
      figures.set(stockKey(row.sourceWarehouseId, row.itemId), {
        available: row.availableQty,
        planned: row.plannedQty,
        free: row.freeQty,
      });
    }
  });
  return { figures, loaded };
};

export const stockOf = (
  stock: StockLookup,
  warehouseId: string,
  itemId: string,
): StockFigures | undefined =>
  stock.loaded.has(warehouseId)
    ? (stock.figures.get(stockKey(warehouseId, itemId)) ?? ZERO)
    : undefined;

export const stockKey = (warehouseId: number | string, itemId: number | string): string =>
  `${String(warehouseId)}:${String(itemId)}`;

export const useManagedItems = (
  plantId: number | null,
  warehouseId: number | null,
): UseQueryResult<ReplenishmentItem[]> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: replenishmentKeys.managed(plantId ?? 0, warehouseId ?? 0),
    enabled: plantId !== null && warehouseId !== null,
    queryFn: async ({ signal }) =>
      (
        await fetchAllPages((page, size) =>
          runRequest(() =>
            client.GET('/logistics/replenishment-items', {
              params: {
                query: {
                  plantId: plantId ?? 0,
                  productionWarehouseId: warehouseId ?? 0,
                  page,
                  size,
                },
              },
              signal,
            }),
          ),
        )
      ).items,
  });
};

export const usePlantManagedItems = (
  plantId: number | null,
  enabled: boolean,
): UseQueryResult<ReplenishmentItem[]> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: replenishmentKeys.plantManaged(plantId ?? 0),
    enabled: plantId !== null && enabled,
    queryFn: async ({ signal }) =>
      (
        await fetchAllPages((page, size) =>
          runRequest(() =>
            client.GET('/logistics/replenishment-items', {
              params: { query: { plantId: plantId ?? 0, page, size } },
              signal,
            }),
          ),
        )
      ).items,
  });
};

export const useItemList = (
  plantId: number | null,
  filters: ItemFilters,
  page: number,
  enabled: boolean,
  size: number = PAGE_SIZE,
): UseQueryResult<{ items: ReplenishmentItem[]; page: PageMeta }> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: replenishmentKeys.items(plantId ?? 0, filters, page, size),
    enabled: enabled && plantId !== null,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/logistics/replenishment-items', {
          params: { query: toItemQuery(plantId ?? 0, filters, page, size) },
          signal,
        }),
      ),
  });
};

export const useRequestList = (
  plantId: number | null,
  filters: RequestFilters,
  page: number,
  enabled: boolean,
  size: number = PAGE_SIZE,
): UseQueryResult<{ items: ReplenishmentRequestView[]; page: PageMeta }> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: replenishmentKeys.requests(plantId ?? 0, filters, page, size),
    enabled: enabled && plantId !== null,
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/logistics/material-issue-requests', {
          params: { query: toRequestQuery(plantId ?? 0, filters, page, size) },
          signal,
        }),
      );
      return {
        items: data.items.map(toRequestView),
        page: data.page,
      };
    },
  });
};

export const useDetail = (id: number | null): UseQueryResult<ReplenishmentDetailView> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: replenishmentKeys.detail(id ?? 0),
    enabled: id !== null,
    staleTime: 0,
    refetchOnMount: 'always',
    queryFn: async ({ signal }) =>
      toDetailView(
        await runRequest(() =>
          client.GET('/logistics/material-issue-requests/{materialIssueRequestId}', {
            params: { path: { materialIssueRequestId: id ?? 0 } },
            signal,
          }),
        ),
      ),
  });
};

export const useHistory = (id: number | null): UseQueryResult<HistoryItem[]> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: replenishmentKeys.history(id ?? 0),
    enabled: id !== null,
    staleTime: 0,
    refetchOnMount: 'always',
    queryFn: async ({ signal }) =>
      (
        await runRequest(() =>
          client.GET('/logistics/material-issue-requests/{materialIssueRequestId}/history', {
            params: { path: { materialIssueRequestId: id ?? 0 } },
            signal,
          }),
        )
      ).items,
  });
};

export const CLOSE_REASON_GROUP = 'REPLENISHMENT_CLOSE_REASON';

export interface CloseReasons {
  options: Option[];
  names: ReadonlyMap<string, string>;
}

export const useCloseReasons = (): UseQueryResult<CloseReasons> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: replenishmentKeys.closeReasons,
    queryFn: async ({ signal }) => {
      const items = (
        await runRequest(() =>
          client.GET('/mdm/code-values', {
            params: {
              query: { codeGroupCode: CLOSE_REASON_GROUP, includeInactive: true, size: 100 },
            },
            signal,
          }),
        )
      ).items;
      return {
        options: items
          .filter((item) => item.isActive)
          .sort((left, right) => left.displayOrder - right.displayOrder)
          .map((item) => ({ value: item.code, label: localName(item.codeName, item.nameVi) })),
        names: new Map(items.map((item) => [item.code, item.codeName])),
      };
    },
  });
};

export const useArrivalList = (
  plantId: number | null,
  filters: ArrivalFilters,
  page: number,
  size: number = PAGE_SIZE,
  enabled = true,
): UseQueryResult<{ items: ReplenishmentArrival[]; page: PageMeta }> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: replenishmentKeys.arrivals(plantId ?? 0, filters, page, size),
    enabled: enabled && plantId !== null,
    staleTime: 0,
    refetchOnMount: 'always',
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/logistics/replenishment-requests/arrivals', {
          params: { query: toArrivalQuery(plantId ?? 0, filters, page, size) },
          signal,
        }),
      ),
  });
};

export const VARIANCE_REASON_GROUP = 'VARIANCE_REASON';

export const useVarianceReasons = (): UseQueryResult<Option[]> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: replenishmentKeys.varianceReasons,
    queryFn: async ({ signal }) =>
      (
        await runRequest(() =>
          client.GET('/mdm/code-values', {
            params: { query: { codeGroupCode: VARIANCE_REASON_GROUP, size: 100 } },
            signal,
          }),
        )
      ).items
        .filter((item) => item.isActive)
        .sort((left, right) => left.displayOrder - right.displayOrder)
        .map((item) => ({ value: item.code, label: localName(item.codeName, item.nameVi) })),
  });
};

export const RUN_LOG_DAYS = 14;

export const addDays = (iso: string, days: number): string => {
  const date = new Date(`${iso}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

export const useRuns = (
  plantId: number | null,
  today: string,
): UseQueryResult<ReplenishmentRun[]> => {
  const { client } = useApiClient();
  const from = addDays(today, -(RUN_LOG_DAYS - 1));
  return useQuery({
    queryKey: replenishmentKeys.runs(plantId ?? 0, from),
    enabled: plantId !== null,
    queryFn: async ({ signal }) =>
      (
        await fetchAllPages((page, size) =>
          runRequest(() =>
            client.GET('/logistics/replenishment-runs', {
              params: {
                query: { plantId: plantId ?? 0, runDateFrom: from, runDateTo: today, page, size },
              },
              signal,
            }),
          ),
        )
      ).items,
  });
};

export const WAREHOUSE_HISTORY_SIZE = 50;

export const useWarehouseHistory = (
  warehouseId: number | null,
): UseQueryResult<ReplenishmentHistoryRow[]> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: replenishmentKeys.warehouseHistory(warehouseId ?? 0),
    enabled: warehouseId !== null,
    queryFn: async ({ signal }) =>
      (
        await runRequest(() =>
          client.GET('/logistics/replenishment-settings/warehouses/{warehouseId}/history', {
            params: {
              path: { warehouseId: warehouseId ?? 0 },
              query: { page: 1, size: WAREHOUSE_HISTORY_SIZE },
            },
            signal,
          }),
        )
      ).items,
  });
};

const SYSTEM_ROLE_NAMES = messages.warehouseLocation.values.systemRoles;

export const useLocationNames = (
  locations: readonly { id: number; code: string }[],
): ReadonlyMap<number, string> => {
  const { client } = useApiClient();
  const ids = [...new Set(locations.map((each) => each.id))];
  const results = useQueries({
    queries: ids.map((locationId) => ({
      queryKey: replenishmentKeys.location(locationId),
      staleTime: 5 * 60 * 1000,
      retry: false,
      queryFn: async () => (await runRequest(() => getLocation(client, locationId))).location,
    })),
  });
  const names = new Map<number, string>();
  for (const each of locations) {
    const found = results[ids.indexOf(each.id)]?.data;
    const role = found?.systemRoleCode;
    names.set(
      each.id,
      role === SYSTEM_LOCATION_ROLE.putawayStaging
        ? SYSTEM_ROLE_NAMES.PUTAWAY_STAGING
        : role === SYSTEM_LOCATION_ROLE.warehouseWhole
          ? SYSTEM_ROLE_NAMES.WAREHOUSE_WHOLE
          : found === undefined
            ? each.code
            : locationOptionLabel(found),
    );
  }
  return names;
};
