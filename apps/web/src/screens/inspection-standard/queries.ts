import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import {
  type QueryClient,
  useQueries,
  useQuery,
  useQueryClient,
  type UseQueryResult,
} from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { codeValueName, masterName } from '../../patterns/master-name';
import { runRequest, toApiError } from '../../patterns/request';
import { plantIdQuery } from '../../patterns/master-data-plant';
import { useXrfMaterialList, type XrfMaterialFilters } from '../xrf-material/queries';
import { DEFAULT_PAGE_SIZE, type PlanListQuery, toListQuery } from './filters';
import { resolveVersionStatus, type VersionScreenStatus } from './plan-version-status';
import type { VersionAuditEvent } from './version-history';
import type {
  InspectionItemSpec,
  InspectionPlan,
  InspectionPlanVersion,
  LookupEntry,
  PageMeta,
  PlanFilters,
} from './types';

type InspectionPlanDetailResponse = components['schemas']['InspectionPlanDetailResponse'];

const ALL_XRF_MATERIALS: XrfMaterialFilters = { q: '', includeInactive: true };
const NO_XRF_MATERIALS: components['schemas']['XrfMaterial'][] = [];
type InspectionPlanVersionDetailResponse =
  components['schemas']['InspectionPlanVersionDetailResponse'];

export interface InspectionPlanListResponse {
  items: InspectionPlan[];
  page: PageMeta;
}

export const planKeys = {
  all: ['inspection-plans'] as const,
  list: (filters: PlanFilters, page: number, size: number = DEFAULT_PAGE_SIZE, plantId = '') =>
    ['inspection-plans', 'list', filters, page, size, plantId] as const,
  filtered: (filters: PlanFilters, plantId = '') =>
    ['inspection-plans', 'list', 'filtered', filters, plantId] as const,
  detail: (inspectionPlanId: number) => ['inspection-plans', 'detail', inspectionPlanId] as const,
  usageCounts: (filters: PlanFilters, plantId = '') =>
    ['inspection-plans', 'usage-counts', filters, plantId] as const,
  listsAll: ['inspection-plans', 'list'] as const,
  usageCountsAll: ['inspection-plans', 'usage-counts'] as const,
};

export interface PlanListPlant {
  plantId: string;
  isChecking: boolean;
}

const UNRESTRICTED: PlanListPlant = { plantId: '', isChecking: false };

export const useInspectionPlanList = (
  filters: PlanFilters,
  page: number,
  size: number = DEFAULT_PAGE_SIZE,
  plant: PlanListPlant = UNRESTRICTED,
): UseQueryResult<InspectionPlanListResponse> => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const plantQuery = plantIdQuery(plant.plantId);

  return useQuery({
    queryKey: planKeys.list(filters, page, size, plant.plantId),
    enabled: !plant.isChecking,
    queryFn: async () => {
      if (!needsClientFilter(filters)) {
        return runRequest(() =>
          client.GET('/quality/inspection-plans', {
            params: { query: { ...toListQuery(filters, page, size), ...plantQuery } },
          }),
        );
      }

      const kept = await queryClient.fetchQuery({
        queryKey: planKeys.filtered(filters, plant.plantId),
        queryFn: () => fetchFilteredPlans(client, queryClient, filters, plantQuery),
      });

      return {
        items: kept.slice((page - 1) * size, page * size),
        page: { page, size, total: kept.length },
      };
    },
  });
};

const needsClientFilter = (filters: PlanFilters): boolean =>
  filters.inactiveOnly || filters.versionStatus !== '';

type ApiClient = ReturnType<typeof useApiClient>['client'];

const latestVersionStatus = async (
  client: ApiClient,
  queryClient: QueryClient,
  inspectionPlanId: number,
): Promise<VersionScreenStatus | null> => {
  const data = await queryClient.fetchQuery({
    queryKey: versionKeys.list(inspectionPlanId),
    queryFn: () =>
      runRequest(() =>
        client.GET('/quality/inspection-plan-versions', {
          params: { query: { inspectionPlanId } },
        }),
      ),
  });
  const latest = [...data.items].sort((left, right) => right.planVersion - left.planVersion)[0];
  return latest === undefined ? null : resolveVersionStatus(latest.statusCode).status;
};

const fetchFilteredPlans = async (
  client: ApiClient,
  queryClient: QueryClient,
  filters: PlanFilters,
  plantQuery: { plantId?: number },
): Promise<InspectionPlanListResponse['items']> => {
  const all = await fetchAllPlans(
    (query) => runRequest(() => client.GET('/quality/inspection-plans', { params: { query } })),
    { ...toListQuery(filters, 1, ALL_PAGE_SIZE), ...plantQuery },
  );
  const kept = all.filter((plan) => !filters.inactiveOnly || !plan.isActive);
  if (filters.versionStatus === '') return kept;

  const statuses = await Promise.all(
    kept.map((plan) => latestVersionStatus(client, queryClient, plan.inspectionPlanId)),
  );
  return kept.filter((_, index) => statuses[index] === filters.versionStatus);
};

export interface PlanUsageCounts {
  all: number;
  active: number;
  inactive: number;
}

const ALL_PAGE_SIZE = 100;

const fetchAllPlans = async (
  request: (query: PlanListQuery & { size?: number }) => Promise<InspectionPlanListResponse>,
  base: PlanListQuery & { size?: number },
): Promise<InspectionPlanListResponse['items']> => {
  const items: InspectionPlanListResponse['items'] = [];

  for (let page = 1; ; page += 1) {
    const response = await request({ ...base, page, size: ALL_PAGE_SIZE });
    items.push(...response.items);
    if (items.length >= response.page.total || response.items.length === 0) return items;
  }
};

export const useLatestVersionStatuses = (
  inspectionPlanIds: readonly number[],
): ((inspectionPlanId: number) => string | null | undefined) => {
  const { client } = useApiClient();
  const results = useQueries({
    queries: inspectionPlanIds.map((inspectionPlanId) => ({
      queryKey: versionKeys.list(inspectionPlanId),
      queryFn: () =>
        runRequest(() =>
          client.GET('/quality/inspection-plan-versions', {
            params: { query: { inspectionPlanId } },
          }),
        ),
    })),
  });

  return (inspectionPlanId) => {
    const data = results[inspectionPlanIds.indexOf(inspectionPlanId)]?.data;
    if (data === undefined) return undefined;
    const latest = [...data.items].sort((left, right) => right.planVersion - left.planVersion)[0];
    return latest === undefined ? null : latest.statusCode;
  };
};

export const isTruncated = (page: PageMeta, shown: number): boolean => page.total > shown;

export const planDetailPath = (inspectionPlanId: number): string =>
  `/quality/inspection-plans/${String(inspectionPlanId)}`;

export const useInspectionPlanDetail = (
  inspectionPlanId: number | null,
): UseQueryResult<InspectionPlanDetailResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: planKeys.detail(inspectionPlanId ?? 0),
    enabled: inspectionPlanId !== null,
    queryFn: () => {
      if (inspectionPlanId === null) {
        throw new Error('기준을 고르기 전에는 상세를 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/quality/inspection-plans/{inspectionPlanId}', {
          params: { path: { inspectionPlanId } },
        }),
      );
    },
  });
};

export interface InspectionPlanVersionListResponse {
  items: InspectionPlanVersion[];
}

export const versionKeys = {
  all: ['inspection-plan-versions'] as const,
  list: (inspectionPlanId: number) =>
    ['inspection-plan-versions', 'list', inspectionPlanId] as const,
  detail: (inspectionPlanVersionId: number) =>
    ['inspection-plan-versions', 'detail', inspectionPlanVersionId] as const,
  items: (inspectionPlanVersionId: number) =>
    ['inspection-plan-versions', 'items', inspectionPlanVersionId] as const,
};

export const useInspectionPlanVersionList = (
  inspectionPlanId: number | null,
): UseQueryResult<InspectionPlanVersionListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: versionKeys.list(inspectionPlanId ?? 0),
    enabled: inspectionPlanId !== null,
    queryFn: () => {
      if (inspectionPlanId === null) {
        throw new Error('기준을 고르기 전에는 버전 목록을 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/quality/inspection-plan-versions', {
          params: { query: { inspectionPlanId } },
        }),
      );
    },
  });
};

export const versionDetailPath = (inspectionPlanVersionId: number): string =>
  `/quality/inspection-plan-versions/${String(inspectionPlanVersionId)}`;

export const useInspectionPlanVersionDetail = (
  inspectionPlanVersionId: number | null,
): UseQueryResult<InspectionPlanVersionDetailResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: versionKeys.detail(inspectionPlanVersionId ?? 0),
    enabled: inspectionPlanVersionId !== null,
    queryFn: () => {
      if (inspectionPlanVersionId === null) {
        throw new Error('버전을 고르기 전에는 상세를 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/quality/inspection-plan-versions/{inspectionPlanVersionId}', {
          params: { path: { inspectionPlanVersionId } },
        }),
      );
    },
  });
};

export interface InspectionItemSpecListResponse {
  items: InspectionItemSpec[];
}

export const useInspectionItemSpecs = (
  inspectionPlanVersionId: number | null,
): UseQueryResult<InspectionItemSpecListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: versionKeys.items(inspectionPlanVersionId ?? 0),
    enabled: inspectionPlanVersionId !== null,
    queryFn: () => {
      if (inspectionPlanVersionId === null) {
        throw new Error('버전을 고르기 전에는 검사 항목을 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/quality/inspection-plan-versions/{inspectionPlanVersionId}/items', {
          params: { path: { inspectionPlanVersionId } },
        }),
      );
    },
  });
};

export interface LookupResult {
  entries: LookupEntry[];
  truncated: boolean;
  isError: boolean;
  isLoading: boolean;
}

export const useXrfMaterialOptions = (enabled: boolean): LookupResult => {
  const materials = useXrfMaterialList(ALL_XRF_MATERIALS, enabled);
  const items = materials.data?.items ?? NO_XRF_MATERIALS;

  return {
    entries: items.map((material) => ({
      value: String(material.xrfMaterialId),
      label: masterName({ nameVi: material.nameVi }, material.materialName),
      isActive: material.isActive,
    })),
    truncated: materials.data !== undefined && materials.data.page.total > items.length,
    isError: materials.isError,
    isLoading: materials.isPending,
  };
};

const EMPTY_ENTRIES: LookupEntry[] = [];

export const lookupKeys = {
  items: ['inspection-standard-items'] as const,
  itemDetail: (itemId: number) => ['inspection-standard-item-detail', itemId] as const,
  routingsAll: ['inspection-standard-routings'] as const,
  routings: (itemId: number) => ['inspection-standard-routings', itemId] as const,
  uoms: ['inspection-standard-uoms'] as const,
  equipment: (equipmentId: number) => ['inspection-standard-equipment', equipmentId] as const,
  codeValues: (codeGroupCode: string) =>
    ['inspection-standard-code-values', codeGroupCode] as const,
};

export const useUomOptions = (excludeCodes?: ReadonlySet<string>): LookupResult => {
  const { client } = useApiClient();

  const uoms = useQuery({
    queryKey: lookupKeys.uoms,
    queryFn: () =>
      runRequest(() => client.GET('/mdm/uoms', { params: { query: { includeInactive: true } } })),
  });

  const data = uoms.data;

  return {
    entries:
      data?.items.map((uom) => ({
        value: String(uom.uomId),
        label: `${uom.uomCode} · ${uom.uomName}`,
        isActive: uom.isActive && excludeCodes?.has(uom.uomCode) !== true,
      })) ?? EMPTY_ENTRIES,
    truncated: data !== undefined && isTruncated(data.page, data.items.length),
    isError: uoms.isError,
    isLoading: uoms.isPending,
  };
};

export const useCodeValueOptions = (codeGroupCode: string): LookupResult => {
  const { client } = useApiClient();

  const codeValues = useQuery({
    queryKey: lookupKeys.codeValues(codeGroupCode),
    queryFn: () =>
      runRequest(() =>
        client.GET('/mdm/code-values', {
          params: { query: { codeGroupCode, includeInactive: true, size: 100 } },
        }),
      ),
  });

  const data = codeValues.data;

  return {
    entries:
      data === undefined
        ? EMPTY_ENTRIES
        : [...data.items]
            .sort((left, right) => left.displayOrder - right.displayOrder)
            .map((value) => ({
              value: value.code,
              label: codeValueName(codeGroupCode, {
                ...value,
                codeName: value.codeName.trim() || value.code,
              }),
              isActive: value.isActive,
            })),
    truncated: data !== undefined && isTruncated(data.page, data.items.length),
    isError: codeValues.isError,
    isLoading: codeValues.isPending,
  };
};

const isNotFound = (error: unknown): boolean => {
  const apiError = toApiError(error);

  return apiError.kind === 'http' && apiError.status === 404;
};

export const useEquipmentNames = (equipmentIds: readonly number[]): LookupResult => {
  const { client } = useApiClient();
  const ids = [...new Set(equipmentIds)];

  const results = useQueries({
    queries: ids.map((equipmentId) => ({
      queryKey: lookupKeys.equipment(equipmentId),
      staleTime: 5 * 60_000,
      queryFn: () =>
        runRequest(() =>
          client.GET('/mdm/equipments/{equipmentId}', { params: { path: { equipmentId } } }),
        ),
    })),
  });

  return {
    entries: results.flatMap((result) =>
      result.data === undefined
        ? []
        : [
            {
              value: String(result.data.equipment.equipmentId),
              label: result.data.equipment.equipmentName,
              isActive: result.data.equipment.isActive,
            },
          ],
    ),
    truncated: false,
    isError: results.some((result) => result.isError && !isNotFound(result.error)),
    isLoading: results.some((result) => result.isPending),
  };
};

export const useItemOptions = (selectedItemId: number | null): LookupResult => {
  const { client } = useApiClient();

  const items = useQuery({
    queryKey: lookupKeys.items,
    queryFn: () =>
      runRequest(() => client.GET('/mdm/items', { params: { query: { includeInactive: true } } })),
  });

  const data = items.data;
  const isMissingSelected =
    data !== undefined &&
    selectedItemId !== null &&
    !data.items.some((item) => item.itemId === selectedItemId);

  const selectedItem = useQuery({
    queryKey: lookupKeys.itemDetail(selectedItemId ?? 0),
    enabled: isMissingSelected,
    staleTime: Infinity,
    queryFn: () => {
      if (selectedItemId === null) {
        throw new Error('품목을 고르기 전에는 품목 상세를 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/mdm/items/{itemId}', { params: { path: { itemId: selectedItemId } } }),
      );
    },
  });

  const listed = data?.items ?? [];
  const extra =
    isMissingSelected && selectedItem.data !== undefined ? [selectedItem.data.item] : [];

  return {
    entries:
      data === undefined
        ? EMPTY_ENTRIES
        : [...listed, ...extra].map((item) => ({
            value: String(item.itemId),
            label: `${item.itemCode} · ${item.itemName}`,
            isActive: item.isActive,
          })),
    truncated: data !== undefined && isTruncated(data.page, data.items.length),
    isError:
      items.isError ||
      (isMissingSelected && selectedItem.isError && !isNotFound(selectedItem.error)),
    isLoading: items.isPending || (isMissingSelected && selectedItem.isPending),
  };
};

const autoRoutingId = (
  routings: readonly { routingId: number; routingVersion: number; statusCode: string }[],
): string | null => {
  const newest = (statusCode: string) =>
    routings
      .filter((row) => row.statusCode === statusCode)
      .reduce<(typeof routings)[number] | null>(
        (best, row) => (best === null || row.routingVersion > best.routingVersion ? row : best),
        null,
      );
  const picked = newest('DRAFT') ?? newest('CONFIRMED');
  return picked === null ? null : String(picked.routingId);
};

export interface RoutingRevision {
  routingId: string;
  routingCode: string;
  routingVersion: number;
  statusCode: string;
}

const EMPTY_REVISIONS: RoutingRevision[] = [];

export const useRoutingOptions = (
  itemId: number | null,
): LookupResult & { autoRoutingId: string | null | undefined; revisions: RoutingRevision[] } => {
  const { client } = useApiClient();

  const routings = useQuery({
    queryKey: lookupKeys.routings(itemId ?? 0),
    enabled: itemId !== null,
    queryFn: () => {
      if (itemId === null) {
        throw new Error('품목을 고르기 전에는 라우팅을 조회하지 않습니다.');
      }

      return runRequest(() => client.GET('/planning/routings', { params: { query: { itemId } } }));
    },
  });

  return {
    entries:
      routings.data?.items.map((routing) => ({
        value: String(routing.routingId),
        label: messages.inspectionStandard.values.routingOption(
          routing.routingCode,
          routing.routingVersion,
        ),
        isActive: true,
      })) ?? EMPTY_ENTRIES,
    truncated: false,
    isError: routings.isError,
    isLoading: itemId !== null && routings.isPending,
    autoRoutingId: routings.data === undefined ? undefined : autoRoutingId(routings.data.items),
    revisions:
      routings.data?.items.map((routing) => ({
        routingId: String(routing.routingId),
        routingCode: routing.routingCode,
        routingVersion: routing.routingVersion,
        statusCode: routing.statusCode,
      })) ?? EMPTY_REVISIONS,
  };
};

export interface ItemNameParts {
  name: string;
  code: string | null;
  typeCode?: string;
}

export const useItemNameLabels = (
  itemIds: readonly (number | null | undefined)[],
): ((itemId: number | null | undefined) => string | null) => {
  const partsOf = useItemNameParts(itemIds);

  return (itemId) => {
    const parts = partsOf(itemId);
    if (parts === null) return null;
    return parts.code === null ? parts.name : `${parts.name} (${parts.code})`;
  };
};

export const useItemNameParts = (
  itemIds: readonly (number | null | undefined)[],
): ((itemId: number | null | undefined) => ItemNameParts | null) => {
  const { client } = useApiClient();
  const ids = [...new Set(itemIds.filter((id): id is number => typeof id === 'number'))];

  const results = useQueries({
    queries: ids.map((itemId) => ({
      queryKey: lookupKeys.itemDetail(itemId),
      queryFn: () =>
        runRequest(() => client.GET('/mdm/items/{itemId}', { params: { path: { itemId } } })),
      select: (data: components['schemas']['ItemDetailResponse']) => ({
        name: masterName(data.item, data.item.itemName),
        code: data.item.itemCode,
        typeCode: data.item.itemTypeCode,
      }),
      retry: false,
      staleTime: Infinity,
    })),
  });

  return (itemId) => {
    if (itemId === null || itemId === undefined) return null;
    const result = results[ids.indexOf(itemId)];
    if (result === undefined || result.isPending) {
      return { name: messages.common.reference.loading, code: null };
    }
    if (result.isError || result.data === undefined) {
      return { name: messages.common.reference.unknown, code: null };
    }
    return result.data;
  };
};

const HISTORY_RANGE_MS = 366 * 24 * 60 * 60 * 1000;

export const useVersionHistory = (
  inspectionPlanVersionId: number | null,
): UseQueryResult<{ items: VersionAuditEvent[] }> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: [...versionKeys.all, 'history', inspectionPlanVersionId ?? 0] as const,
    enabled: inspectionPlanVersionId !== null,
    staleTime: 0,
    queryFn: async () => {
      if (inspectionPlanVersionId === null) {
        throw new Error('버전을 고르기 전에는 변경 이력을 조회하지 않습니다.');
      }
      const now = Date.now();
      const data = await runRequest(() =>
        client.GET('/audit/events', {
          params: {
            query: {
              targetTypeCode: 'INSPECTION_PLAN_VERSION',
              targetId: inspectionPlanVersionId,
              occurredFrom: new Date(now - HISTORY_RANGE_MS).toISOString(),
              occurredTo: new Date(now + 60 * 1000).toISOString(),
              size: 100,
            },
          },
        }),
      );
      return {
        items: data.items.map((item) => ({
          auditEventId: item.auditEventId,
          occurredAt: item.occurredAt,
          eventTypeCode: item.eventTypeCode,
          beforeValue: (item.beforeValue ?? null) as Record<string, unknown> | null,
          afterValue: (item.afterValue ?? null) as Record<string, unknown> | null,
          performedBy: item.performedBy ?? null,
        })),
      };
    },
  });
};

export const useUserNames = (
  userIds: readonly (number | null)[],
): ((userId: number) => string | null) => {
  const { client } = useApiClient();
  const ids = [...new Set(userIds.filter((id): id is number => id !== null))];

  const results = useQueries({
    queries: ids.map((appUserId) => ({
      queryKey: ['inspection-standard', 'user-name', appUserId] as const,
      queryFn: async () => {
        const data = await runRequest(() =>
          client.GET('/app/users/{appUserId}', { params: { path: { appUserId } } }),
        );
        return data.appUser.userName;
      },
      retry: false,
      staleTime: Infinity,
    })),
  });

  return (userId) => results[ids.indexOf(userId)]?.data ?? null;
};
