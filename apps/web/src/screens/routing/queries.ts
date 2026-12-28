import { getItemRoutings, type components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueries, useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchCodeValueList } from '../../patterns/code-value-list';
import { lookupDisplayLabel } from '../../patterns/lookup-display';
import { plantIdQuery } from '../../patterns/master-data-plant';
import { masterName } from '../../patterns/master-name';
import { runRequest } from '../../patterns/request';
import type { RoutingAuditEvent } from './revision-history';
import type {
  ItemFilters,
  LookupEntry,
  Process,
  ProcessDetailResponse,
  ProcessActiveState,
  ProcessFilters,
  LatestRoutingStatus,
} from './types';
import { localName } from '../../patterns/master-name';
import { fetchAllPages } from '../../patterns/fetch-all-pages';

type PageMeta = components['schemas']['PageMeta'];
type Item = components['schemas']['Item'];
type Routing = components['schemas']['Routing'];
type RoutingDetailResponse = components['schemas']['RoutingDetailResponse'];
type RoutingOperation = components['schemas']['RoutingOperation'];

export interface ItemListResponse {
  items: Item[];
  page: PageMeta;
}

export interface RoutingListResponse {
  items: Routing[];
}

export const itemKeys = {
  all: ['routing-items'] as const,
  list: (filters: ItemFilters, paging: ListPaging, plantId: string) =>
    ['routing-items', 'list', filters, paging, plantId] as const,
};

export interface ListPaging {
  page: number;
  size: number;
}

export const useItemList = (
  filters: ItemFilters,
  paging: ListPaging,
  plantId = '',
  enabled = true,
): UseQueryResult<ItemListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: itemKeys.list(filters, paging, plantId),
    enabled,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/mdm/items', {
          params: {
            query: {
              ...(filters.q === '' ? {} : { q: filters.q }),
              ...itemStatusQuery(filters),
              ...itemBomQuery(filters),
              ...plantIdQuery(plantId),
              page: paging.page,
              size: paging.size,
            },
          },
          signal,
        }),
      ),
  });
};

const itemStatusQuery = (
  filters: Pick<ItemFilters, 'onlyWithoutRouting' | 'latestStatus'>,
): { hasRouting?: false; latestRoutingStatus?: LatestRoutingStatus } => {
  if (filters.onlyWithoutRouting) return { hasRouting: false };
  return filters.latestStatus === '' ? {} : { latestRoutingStatus: filters.latestStatus };
};

export const itemBomQuery = (filters: Pick<ItemFilters, 'includeNoBom'>): { hasBom?: true } =>
  filters.includeNoBom ? {} : { hasBom: true };

export type ItemStatusChip = '' | LatestRoutingStatus | 'NONE';

export const toStatusFilters = (
  chip: ItemStatusChip,
): Pick<ItemFilters, 'onlyWithoutRouting' | 'latestStatus'> =>
  chip === 'NONE'
    ? { onlyWithoutRouting: true, latestStatus: '' }
    : { onlyWithoutRouting: false, latestStatus: chip };

export const isTruncated = (page: PageMeta, shown: number): boolean => page.total > shown;

export const routingKeys = {
  all: ['routings'] as const,
  list: (itemId: number) => ['routings', 'list', itemId] as const,
  detail: (routingId: number) => ['routings', 'detail', routingId] as const,
  operations: (routingId: number) => ['routings', 'operations', routingId] as const,
  dependencies: (routingId: number) => ['routings', 'dependencies', routingId] as const,
};

export const routingDetailPath = (routingId: number): string =>
  `/planning/routings/${String(routingId)}`;

export const useRoutingList = (itemId: number | null): UseQueryResult<RoutingListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: routingKeys.list(itemId ?? 0),
    enabled: itemId !== null,
    queryFn: ({ signal }) => {
      if (itemId === null) {
        throw new Error('품목을 고르기 전에는 Rev 목록을 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/planning/routings', { params: { query: { itemId } }, signal }),
      );
    },
  });
};

export interface ItemRevisionSummary {
  defaultRevision: Routing | null;
  latestRevision: Routing | null;
  revisionCount: number;
}

export const useItemRevisionSummaries = (
  itemIds: readonly number[],
): ReadonlyMap<number, ItemRevisionSummary> => {
  const { client } = useApiClient();

  const results = useQueries({
    queries: itemIds.map((itemId) => ({
      queryKey: routingKeys.list(itemId),
      queryFn: () => runRequest(() => getItemRoutings(client, itemId)),
    })),
  });

  const byItem = new Map<number, ItemRevisionSummary>();
  results.forEach((result, index) => {
    const itemId = itemIds[index];
    if (itemId === undefined || result.data === undefined) return;
    const rows = result.data.items;
    const latestRevision = rows.reduce<Routing | null>(
      (latest, row) =>
        latest === null || row.routingVersion > latest.routingVersion ? row : latest,
      null,
    );
    byItem.set(itemId, {
      defaultRevision: rows.find((row) => row.isDefault === true) ?? null,
      latestRevision,
      revisionCount: rows.length,
    });
  });
  return byItem;
};

export const useRoutingDetail = (
  routingId: number | null,
): UseQueryResult<RoutingDetailResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: routingKeys.detail(routingId ?? 0),
    enabled: routingId !== null,
    queryFn: ({ signal }) => {
      if (routingId === null) {
        throw new Error('Rev를 고르기 전에는 상세를 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/planning/routings/{routingId}', { params: { path: { routingId } }, signal }),
      );
    },
  });
};

export interface RoutingOperationListResponse {
  items: RoutingOperation[];
}

export const useRoutingOperations = (
  routingId: number | null,
): UseQueryResult<RoutingOperationListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: routingKeys.operations(routingId ?? 0),
    enabled: routingId !== null,
    queryFn: ({ signal }) => {
      if (routingId === null) {
        throw new Error('Rev를 고르기 전에는 공정 라인을 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/planning/routings/{routingId}/operations', {
          params: { path: { routingId } },
          signal,
        }),
      );
    },
  });
};

type RoutingOperationDependencyListResponse =
  components['schemas']['RoutingOperationDependencyListResponse'];

export const useOperationDependencies = (
  routingId: number | null,
): UseQueryResult<RoutingOperationDependencyListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: routingKeys.dependencies(routingId ?? 0),
    enabled: routingId !== null,
    queryFn: ({ signal }) => {
      if (routingId === null) {
        throw new Error('Rev를 고르기 전에는 선후행을 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/planning/routings/{routingId}/operation-dependencies', {
          params: { path: { routingId } },
          signal,
        }),
      );
    },
  });
};

export interface DependencyTypeOption {
  code: string;
  codeName: string;
}

export const useDependencyTypeOptions = (): UseQueryResult<DependencyTypeOption[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['routing-dependency-types'] as const,
    queryFn: async (context) => {
      const data = await fetchCodeValueList(context, client, {
        codeGroupCode: 'ROUTING_OPERATION_DEPENDENCY_TYPE',
      });

      return data.items
        .filter((item) => item.isActive)
        .sort((left, right) => left.displayOrder - right.displayOrder)
        .map((item) => ({ code: item.code, codeName: masterName(item, item.codeName) }));
    },
  });
};

export const processKeys = {
  all: ['routing-processes'] as const,
  list: (filters: ProcessFilters, paging: ListPaging, plantId: string) =>
    ['routing-processes', 'list', filters, paging, plantId] as const,
  detail: (processId: number) => ['routing-processes', 'detail', processId] as const,
  options: ['routing-processes', 'options'] as const,
  types: ['routing-processes', 'types'] as const,
};

export const processDetailPath = (processId: number): string =>
  `/mdm/processes/${String(processId)}`;

export interface ProcessListResponse {
  items: Process[];
  page: PageMeta;
}

export const useProcessList = (
  filters: ProcessFilters,
  paging: ListPaging,
  plantId: string,
  enabled: boolean,
): UseQueryResult<ProcessListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: processKeys.list(filters, paging, plantId),
    enabled,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/mdm/processes', {
          params: {
            query: {
              ...(filters.q === '' ? {} : { q: filters.q }),
              ...processListScope(filters.activeState),
              ...(filters.processTypeCode === ''
                ? {}
                : { processTypeCode: filters.processTypeCode }),
              ...plantIdQuery(plantId),
              page: paging.page,
              size: paging.size,
            },
          },
          signal,
        }),
      ),
  });
};

export const processActiveQuery = (state: ProcessActiveState): { isActive?: boolean } =>
  state === '' ? {} : { isActive: state === 'ACTIVE' };

export const processListScope = (
  state: ProcessActiveState,
): { includeInactive?: boolean; isActive?: boolean } =>
  state === '' ? { includeInactive: true } : processActiveQuery(state);

export const useProcessDetail = (
  processId: number | null,
): UseQueryResult<ProcessDetailResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: processKeys.detail(processId ?? 0),
    enabled: processId !== null,
    queryFn: ({ signal }) => {
      if (processId === null) throw new Error('공정을 고르기 전에는 상세를 조회하지 않습니다.');

      return runRequest(() =>
        client.GET('/mdm/processes/{processId}', { params: { path: { processId } }, signal }),
      );
    },
  });
};

export interface ProcessTypeOption {
  value: string;
  label: string;
}

export const useProcessTypeOptions = (): UseQueryResult<ProcessTypeOption[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: processKeys.types,
    queryFn: async (context) => {
      const data = await fetchCodeValueList(context, client, { codeGroupCode: 'PROCESS_TYPE' });

      return data.items
        .filter((item) => item.isActive)
        .sort((left, right) => left.displayOrder - right.displayOrder)
        .map((item) => ({ value: item.code, label: localName(item.codeName, item.nameVi) }));
    },
  });
};

export interface ProcessLookupResult {
  entries: LookupEntry[];
  truncated: boolean;
  isError: boolean;
  isLoading: boolean;
}

const EMPTY_ENTRIES: LookupEntry[] = [];

export const processDisplayName = (process: {
  processName: string;
  processCode?: string | null;
  isActive?: boolean;
}): string => {
  const code = process.processCode?.trim() ?? '';
  const name = code === '' ? process.processName : `${process.processName} (${code})`;
  return process.isActive === false ? `${messages.routing.values.inactiveMarker} ${name}` : name;
};

export const processSelectOptions = (
  source: ProcessLookupResult,
  selected: string,
  inCurrentPlant: (plantId: number | undefined) => boolean = () => true,
): { value: string; label: string }[] => {
  const options = source.entries
    .filter(
      (entry) => (entry.isActive && inCurrentPlant(entry.plantId)) || entry.value === selected,
    )
    .map((entry) => ({ value: entry.value, label: entry.label }));
  return selected === '' || options.some((option) => option.value === selected)
    ? options
    : [...options, { value: selected, label: lookupDisplayLabel(source, selected) }];
};

export const useProcessOptions = (): ProcessLookupResult => {
  const { client } = useApiClient();

  const processes = useQuery({
    queryKey: processKeys.options,
    queryFn: ({ signal }) =>
      fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/mdm/processes', {
            params: { query: { includeInactive: true, page, size } },
            signal,
          }),
        ),
      ),
  });

  const data = processes.data;

  return {
    entries:
      data?.items.map((process) => ({
        value: String(process.processId),
        label: processDisplayName(process),
        isActive: process.isActive,
        plantId: process.plantId,
      })) ?? EMPTY_ENTRIES,
    truncated: data !== undefined && isTruncated(data.page, data.items.length),
    isError: processes.isError,
    isLoading: processes.isPending,
  };
};

const HISTORY_RANGE_MS = 366 * 24 * 60 * 60 * 1000;

export const useRoutingHistory = (
  routingId: number | null,
): UseQueryResult<{ items: RoutingAuditEvent[] }> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: [...routingKeys.all, 'history', routingId ?? 0] as const,
    enabled: routingId !== null,
    staleTime: 0,
    queryFn: async ({ signal }) => {
      if (routingId === null) throw new Error('Rev를 고르기 전에는 변경 이력을 조회하지 않습니다.');
      const now = Date.now();
      const data = await runRequest(() =>
        client.GET('/audit/events', {
          params: {
            query: {
              targetTypeCode: 'ROUTING',
              targetId: routingId,
              occurredFrom: new Date(now - HISTORY_RANGE_MS).toISOString(),
              occurredTo: new Date(now + 60 * 1000).toISOString(),
              size: 100,
            },
          },
          signal,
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
      queryKey: ['routing', 'user-name', appUserId] as const,
      queryFn: async ({ signal }) => {
        const data = await runRequest(() =>
          client.GET('/app/users/{appUserId}', { params: { path: { appUserId } }, signal }),
        );
        return data.appUser.userName;
      },
      retry: false,
      staleTime: Infinity,
    })),
  });

  return (userId) => results[ids.indexOf(userId)]?.data ?? null;
};
export interface PqcPlanForItem {
  inspectionPlanId: number;
  code: string;
  name: string;
}

export const usePqcPlanForItem = (itemId: number | null): UseQueryResult<PqcPlanForItem | null> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['inspection-plans', 'routing-pqc', itemId ?? 0] as const,
    enabled: itemId !== null,
    queryFn: async ({ signal }): Promise<PqcPlanForItem | null> => {
      const { items } = await runRequest(() =>
        client.GET('/quality/inspection-plans', {
          params: { query: { inspectionTypeCode: 'PQC', itemId: itemId ?? 0 } },
          signal,
        }),
      );
      const [plan] = items;
      return plan === undefined
        ? null
        : {
            inspectionPlanId: plan.inspectionPlanId,
            code: plan.inspectionPlanCode,
            name: plan.inspectionPlanName,
          };
    },
  });
};
