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

export const PAGE_SIZE = 50;

/** 고를 쪽 크기 — 품질 목록과 같은 10 · 20 · 50건, 기본은 종전대로 50건(#360). */
export const LIST_PAGE_SIZES = [10, 20, PAGE_SIZE] as const;
export type ListPageSize = (typeof LIST_PAGE_SIZES)[number];

/** 이 화면이 소유하는 캐시 키. 쓰기가 성공하면 `all` 을 무효화해 목록 · 상세를 함께 다시 받는다. */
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

/**
 * 공장 0시 자동 배포 설정(서버 #1357). 서버가 아직 이 경로를 주지 않으면 실패로 끝나고, 화면은
 * 스위치를 두지 않는다 — 다시 시도하지 않는다.
 */
export const useReleaseSetting = (plantId: number | null): UseQueryResult<ReleaseSetting> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: statusKeys.releaseSetting(plantId ?? 0),
    enabled: plantId !== null,
    retry: false,
    queryFn: () =>
      runRequest(() =>
        client.GET('/logistics/material-issue-release-settings', {
          params: { query: { plantId: plantId ?? 0 } },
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

/** 0시 자동 배포 켜고 끄기 — `NOW` 면 밀린 대기 요청을 바로 배포하고 그 결과(`release`)를 돌려준다. */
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
    /* 바로 배포한 요청의 상태가 바뀌므로 목록 · 상세도 다시 받는다. */
    invalidateKeys: [statusKeys.all],
    knownFields: [],
    onSuccess,
  });
};

/**
 * 공장 선택지 — 위 줄 사업부의 공장만 낸다(사용자 지시 2026-12-10). 첫 공장이 기본값이라 창고 선택지도
 * 지금 공장 것으로 시작한다. 사업부를 정할 근거가 없으면 거르지 않는다.
 */
export const usePlants = (): UseQueryResult<Plant[]> => {
  const { client } = useApiClient();
  const inCurrentPlant = useCurrentPlantFilter();
  return useQuery({
    queryKey: statusKeys.plants,
    queryFn: async () =>
      (
        await fetchAllPages((page, size) =>
          runRequest(() => client.GET('/mdm/plants', { params: { query: { page, size } } })),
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
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/logistics/material-issue-requests', {
          params: { query: toListQuery(filters, page, size) },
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
    queryFn: async () =>
      toDetailView(
        await runRequest(() =>
          client.GET('/logistics/material-issue-requests/{materialIssueRequestId}', {
            params: { path: { materialIssueRequestId: id ?? 0 } },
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
    queryFn: async () =>
      (
        await runRequest(() =>
          client.GET('/logistics/material-issue-requests/{materialIssueRequestId}/history', {
            params: { path: { materialIssueRequestId: id ?? 0 } },
          }),
        )
      ).items,
  });
};

export interface Option {
  value: string;
  label: string;
}

/** 출발 생산 창고로 고를 수 있는 창고 — 그 공장의 사용 중인 창고(서버가 창고 유형을 다시 본다). */
export const useWarehouseOptions = (plantId: number | null): UseQueryResult<Option[]> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: statusKeys.warehouses(plantId ?? 0),
    enabled: plantId !== null,
    queryFn: async () =>
      (
        await fetchAllPages((page, size) =>
          runRequest(() =>
            client.GET('/mdm/warehouses', {
              params: { query: { plantId: plantId ?? 0, includeInactive: false, page, size } },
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

/** 새 규칙 요청의 출발 생산 창고 후보 — W/O 공장의 생산 창고(계약 §2, FR-010). */
export const useWorkOrderWarehouseOptions = (
  workOrderId: number | null,
): UseQueryResult<Option[]> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: ['material-issue-status', 'work-order-warehouses', workOrderId ?? 0] as const,
    enabled: workOrderId !== null,
    queryFn: async () =>
      (
        (
          await runRequest(() =>
            client.GET('/production/work-orders/{workOrderId}', {
              params: { path: { workOrderId: workOrderId ?? 0 } },
            }),
          )
        ).productionWarehouses ?? []
      ).map((warehouse) => ({
        value: String(warehouse.warehouseId),
        label: `${warehouse.warehouseCode} ${warehouse.warehouseName}`,
      })),
  });
};

/** 입고지로 고를 수 있는 위치 — 지금 입고지와 같은 창고의 위치. */
export const useDestinationOptions = (locationId: number | null): UseQueryResult<Option[]> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: statusKeys.locations(locationId ?? 0),
    enabled: locationId !== null,
    queryFn: async () => {
      const { location } = await runRequest(() =>
        client.GET('/mdm/locations/{locationId}', {
          params: { path: { locationId: locationId ?? 0 } },
        }),
      );
      const list = await runRequest(() =>
        client.GET('/mdm/locations', {
          params: { query: { warehouseId: location.warehouseId, includeInactive: false } },
        }),
      );
      return list.items.map((item) => ({
        value: String(item.locationId),
        label: locationOptionLabel(item),
      }));
    },
  });
};

/**
 * LOT 줄 「위치」 칸의 글 — 위치 코드마다 별칭이 있으면 별칭, 없으면 코드(사용자 지시 2026-12-10). 위치 코드는 모든 창고를
 * 통틀어 유일해서 코드 하나로 한 건을 찾는다(`locationCode` 정확 일치). 받기 전 · 못 받으면 코드 그대로다.
 */
export const useLocationAliases = (codes: readonly string[]): ((code: string) => string) => {
  const { client } = useApiClient();
  const unique = [...new Set(codes)].sort();
  const results = useQueries({
    queries: unique.map((code) => ({
      queryKey: statusKeys.locationByCode(code),
      staleTime: 5 * 60_000,
      queryFn: async () => {
        const list = await runRequest(() =>
          client.GET('/mdm/locations', {
            params: { query: { locationCode: code, includeInactive: true } },
          }),
        );
        return list.items.find((item) => item.locationCode === code)?.aliasName?.trim() ?? '';
      },
    })),
  });
  const aliases = new Map(unique.map((code, index) => [code, results[index]?.data ?? '']));
  return (code) => aliases.get(code) || code;
};

/** 수정(PUT, 본문 `versionNo`). 진행 있음이면 `lines` 만 싣는다 — 화면이 고르는 칸을 정한다. */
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

/** 출고 요청 사유 코드 → 이름 — 이력 「예정분을 가져감」의 사유를 이름으로 보인다. */
export const useReasonNames = (): UseQueryResult<Map<string, string>> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: ['material-issue-status', 'reasons'] as const,
    queryFn: async () =>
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
            }),
          )
        ).items.map((item) => [item.code, item.codeName]),
      ),
  });
};

/** 오류 응답에 이 업무 코드가 있는가 — 422 `HOLIDAY_ACK_REQUIRED` · 409 `STATE_LOCKED` 등. */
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
