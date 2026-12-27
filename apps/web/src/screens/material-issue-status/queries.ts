import type { ApiError, components } from '@omf-mes/api-client';
import { useQueries, useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useCurrentPlantFilter } from '../../patterns/master-data-plant';
import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import { useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import { runRequest } from '../../patterns/request';
import { toListQuery, type StatusFilters } from './filters';
import type {
  MaterialIssueRequestCancel,
  MaterialIssueRequestDetailView,
  MaterialIssueRequestHistoryItem,
  MaterialIssueRequestUpdate,
  MaterialIssueRequestView,
} from './api-types';
import { toDetailView, toRequestView } from './api-types';
import { locationOptionLabel } from '../../patterns/location-label';

type Plant = components['schemas']['Plant'];
type PageMeta = components['schemas']['PageMeta'];

export const PAGE_SIZE = 100;

export const LIST_PAGE_SIZES = [10, 20, 50, PAGE_SIZE] as const;
export type ListPageSize = (typeof LIST_PAGE_SIZES)[number];

export const statusKeys = {
  all: ['material-issue-status'] as const,
  plants: ['material-issue-status', 'plants'] as const,
  list: (filters: StatusFilters, page: number, size: number) =>
    ['material-issue-status', 'list', filters, page, size] as const,
  detail: (id: number) => ['material-issue-status', 'detail', id] as const,
  history: (id: number) => ['material-issue-status', 'history', id] as const,
  warehouses: (plantId: number) => ['material-issue-status', 'warehouses', plantId] as const,
  locations: (locationId: number) => ['material-issue-status', 'locations', locationId] as const,
  locationByCode: (code: string) => ['material-issue-status', 'location-code', code] as const,
  releaseSetting: (plantId: number) =>
    ['material-issue-status', 'release-setting', plantId] as const,
};

export type ReleaseSetting = components['schemas']['MaterialIssueReleaseSetting'];
export type ReleaseSettingResult = components['schemas']['MaterialIssueReleaseSettingResult'];

export const useReleaseSetting = (plantId: number | null): UseQueryResult<ReleaseSetting> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: statusKeys.releaseSetting(plantId ?? 0),
    enabled: plantId !== null,
    retry: false,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/logistics/material-issue-release-settings', {
          params: { query: { plantId: plantId ?? 0 } },
          signal,
        }),
      ),
  });
};

export interface ReleaseSave {
  plantId: number;
  enabled: boolean;
  start?: 'NOW' | 'TOMORROW';
  versionNo: number;
}

export const useSaveReleaseSetting = (
  onSuccess: (saved: ReleaseSettingResult) => void,
): MasterWriteResult<ReleaseSave> => {
  const { client } = useApiClient();
  return useMasterWrite<ReleaseSave, ReleaseSettingResult>({
    request: ({ plantId, enabled, start, versionNo }, headers) =>
      client.PUT('/logistics/material-issue-release-settings/plants/{plantId}', {
        params: {
          path: { plantId },
          header: { 'Idempotency-Key': headers['Idempotency-Key'] },
        },
        body:
          enabled && start !== undefined ? { enabled, start, versionNo } : { enabled, versionNo },
      }),
    etagPath: null,
    invalidateKeys: [statusKeys.all],
    knownFields: [],
    onSuccess,
  });
};

export const usePlants = (): UseQueryResult<Plant[]> => {
  const { client } = useApiClient();
  const inCurrentPlant = useCurrentPlantFilter();
  return useQuery({
    queryKey: statusKeys.plants,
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

export const useRequestList = (
  filters: StatusFilters,
  page: number,
  size: number,
  enabled: boolean,
): UseQueryResult<{ items: MaterialIssueRequestView[]; page: PageMeta }> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: statusKeys.list(filters, page, size),
    enabled,
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/logistics/material-issue-requests', {
          params: { query: toListQuery(filters, page, size) },
          signal,
        }),
      );
      return { items: data.items.map(toRequestView), page: data.page };
    },
  });
};

export const useRequestDetail = (
  id: number | null,
): UseQueryResult<MaterialIssueRequestDetailView> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: statusKeys.detail(id ?? 0),
    enabled: id !== null,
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

export const useRequestHistory = (
  id: number | null,
): UseQueryResult<MaterialIssueRequestHistoryItem[]> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: statusKeys.history(id ?? 0),
    enabled: id !== null,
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

export interface Option {
  value: string;
  label: string;
}

export const useWarehouseOptions = (plantId: number | null): UseQueryResult<Option[]> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: statusKeys.warehouses(plantId ?? 0),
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
        })),
  });
};

export const useWorkOrderWarehouseOptions = (
  workOrderId: number | null,
): UseQueryResult<Option[]> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: ['material-issue-status', 'work-order-warehouses', workOrderId ?? 0] as const,
    enabled: workOrderId !== null,
    queryFn: async ({ signal }) =>
      (
        (
          await runRequest(() =>
            client.GET('/production/work-orders/{workOrderId}', {
              params: { path: { workOrderId: workOrderId ?? 0 } },
              signal,
            }),
          )
        ).productionWarehouses ?? []
      ).map((warehouse) => ({
        value: String(warehouse.warehouseId),
        label: `${warehouse.warehouseCode} ${warehouse.warehouseName}`,
      })),
  });
};

export const useDestinationOptions = (locationId: number | null): UseQueryResult<Option[]> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: statusKeys.locations(locationId ?? 0),
    enabled: locationId !== null,
    queryFn: async ({ signal }) => {
      const { location } = await runRequest(() =>
        client.GET('/mdm/locations/{locationId}', {
          params: { path: { locationId: locationId ?? 0 } },
          signal,
        }),
      );
      const list = await runRequest(() =>
        client.GET('/mdm/locations', {
          params: { query: { warehouseId: location.warehouseId, includeInactive: false } },
          signal,
        }),
      );
      return list.items.map((item) => ({
        value: String(item.locationId),
        label: locationOptionLabel(item),
      }));
    },
  });
};

export const useLocationAliases = (
  codes: readonly string[],
): ((code: string, aliasName: string | null | undefined) => string) => {
  const { client } = useApiClient();
  const unique = [...new Set(codes)].sort();
  const results = useQueries({
    queries: unique.map((code) => ({
      queryKey: statusKeys.locationByCode(code),
      staleTime: 5 * 60_000,
      queryFn: async ({ signal }) => {
        const list = await runRequest(() =>
          client.GET('/mdm/locations', {
            params: { query: { locationCode: code, includeInactive: true } },
            signal,
          }),
        );
        return list.items.find((item) => item.locationCode === code)?.aliasName?.trim() ?? '';
      },
    })),
  });
  const aliases = new Map(unique.map((code, index) => [code, results[index]?.data ?? '']));
  return (code, aliasName) =>
    locationOptionLabel({
      locationCode: code,
      aliasName: aliasName === undefined ? aliases.get(code) : aliasName,
    });
};

export const useUpdateRequest = (
  id: number | null,
  onSuccess: (saved: MaterialIssueRequestDetailView) => void,
): MasterWriteResult<MaterialIssueRequestUpdate> => {
  const { client } = useApiClient();
  return useMasterWrite({
    request: (body, headers) =>
      client.PUT('/logistics/material-issue-requests/{materialIssueRequestId}', {
        params: {
          path: { materialIssueRequestId: id ?? 0 },
          header: { 'Idempotency-Key': headers['Idempotency-Key'] },
        },
        body,
      }),
    etagPath: null,
    invalidateKeys: [statusKeys.all],
    knownFields: [],
    onSuccess: (raw) => onSuccess(toDetailView(raw)),
  });
};

export const useCancelRequest = (
  id: number | null,
  onSuccess: (saved: MaterialIssueRequestDetailView) => void,
): MasterWriteResult<MaterialIssueRequestCancel> => {
  const { client } = useApiClient();
  return useMasterWrite({
    request: (body, headers) =>
      client.POST('/logistics/material-issue-requests/{materialIssueRequestId}:cancel', {
        params: {
          path: { materialIssueRequestId: id ?? 0 },
          header: { 'Idempotency-Key': headers['Idempotency-Key'] },
        },
        body,
      }),
    etagPath: null,
    invalidateKeys: [statusKeys.all],
    knownFields: [],
    onSuccess: (raw) => onSuccess(toDetailView(raw)),
  });
};

export const useReasonNames = (): UseQueryResult<Map<string, string>> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: ['material-issue-status', 'reasons'] as const,
    queryFn: async ({ signal }) =>
      new Map(
        (
          await runRequest(() =>
            client.GET('/mdm/code-values', {
              params: {
                query: {
                  codeGroupCode: 'MATERIAL_ISSUE_REQUEST_REASON',
                  includeInactive: true,
                  size: 100,
                },
              },
              signal,
            }),
          )
        ).items.map((item) => [item.code, item.codeName]),
      ),
  });
};

export const hasErrorCode = (error: ApiError | null, code: string): boolean => {
  if (error === null) return false;
  switch (error.kind) {
    case 'validation':
    case 'stateLocked':
      return error.errors.some((item) => item.code === code);
    case 'conflict':
    case 'http':
      return error.code === code;
    default:
      return false;
  }
};
