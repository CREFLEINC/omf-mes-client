import { named } from '@omf-mes/i18n';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { useApiClient } from '../api-context';
import { fetchCodeValueList } from '../code-value-list';
import { fetchAllPages } from '../fetch-all-pages';
import { codeValueName } from '../master-name';
import { plantsInScope } from '../oa-access';
import { fetchPlantList } from '../plant-list';
import { runRequest } from '../request';
import { useSession } from '../session';
import type { ListCondition } from './lot-list-state';
import type {
  BackwardTree,
  ForwardTree,
  TraceDirection,
  TraceLotPage,
  TraceStartMatch,
} from './types';

type Client = ReturnType<typeof useApiClient>['client'];

export const LIST_PAGE_SIZE = 100;

export const traceTreeKeys = {
  all: ['trace-tree'] as const,
  plants: ['trace-tree', 'plants'] as const,
  recent: (direction: TraceDirection, plantId: number) =>
    ['trace-tree', 'recent', direction, plantId] as const,
  condition: (direction: TraceDirection, plantId: number, condition: ListCondition) =>
    ['trace-tree', 'condition', direction, plantId, condition] as const,
  tree: (direction: TraceDirection, plantId: number, lotId: number, serialNo: string | null) =>
    ['trace-tree', 'tree', direction, plantId, lotId, serialNo] as const,
  lot: (lotId: number) => ['trace-tree', 'lot', lotId] as const,
  codes: (group: string) => ['trace-tree', 'codes', group] as const,
  partners: (role: PartnerRole) => ['trace-tree', 'partners', role] as const,
};

export interface TracePlant {
  plantId: number;
  plantCode: string;
  plantName: string;
}

export const useTracePlants = () => {
  const { client } = useApiClient();
  const { session } = useSession();
  return useQuery({
    queryKey: traceTreeKeys.plants,
    enabled: session !== null && session !== undefined,
    staleTime: Infinity,
    queryFn: (context) => fetchPlantList(context, client, { includeInactive: false }),
    select: (data): TracePlant[] =>
      plantsInScope(session?.scopes ?? [], data.items)
        .filter((plant) => plant.isActive)
        .sort((left, right) => left.plantCode.localeCompare(right.plantCode))
        .map((plant) => ({
          plantId: plant.plantId,
          plantCode: plant.plantCode,
          plantName: plant.plantName,
        })),
  });
};

const fetchLots = (
  client: Client,
  direction: TraceDirection,
  query: {
    plantId: number;
    partnerId?: number;
    dateFrom?: string;
    dateTo?: string;
    page?: number;
    size?: number;
  },
  signal?: AbortSignal,
): Promise<TraceLotPage> =>
  runRequest(() =>
    direction === 'FORWARD'
      ? client.GET('/trace/material-trace-lots', { params: { query }, signal })
      : client.GET('/trace/product-trace-lots', { params: { query }, signal }),
  );

export const useRecentLots = (
  direction: TraceDirection,
  plantId: number | null,
  enabled: boolean,
) => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: traceTreeKeys.recent(direction, plantId ?? 0),
    enabled: enabled && plantId !== null,
    queryFn: ({ signal }) => fetchLots(client, direction, { plantId: plantId ?? 0 }, signal),
  });
};

export const useConditionLots = (
  direction: TraceDirection,
  plantId: number | null,
  condition: ListCondition | null,
) => {
  const { client } = useApiClient();
  const ready = plantId !== null && condition !== null;
  return useInfiniteQuery({
    queryKey: traceTreeKeys.condition(
      direction,
      plantId ?? 0,
      condition ?? { partnerId: 0, from: '', to: '' },
    ),
    enabled: ready,
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      fetchLots(client, direction, {
        plantId: plantId ?? 0,
        partnerId: condition?.partnerId,
        dateFrom: condition?.from,
        dateTo: condition?.to,
        page: pageParam,
        size: LIST_PAGE_SIZE,
      }),
    getNextPageParam: (last) =>
      last.page.page * last.page.size < last.page.total ? last.page.page + 1 : undefined,
  });
};

export const fetchTraceStarts = async (
  client: Client,
  direction: TraceDirection,
  plantId: number,
  q: string,
): Promise<TraceStartMatch[]> =>
  (
    await runRequest(() =>
      client.GET('/trace/trace-starts', { params: { query: { plantId, direction, q } } }),
    )
  ).matches;

export const fetchLotNo = async (client: Client, lotId: number): Promise<string> =>
  (await runRequest(() => client.GET('/trace/lots/{lotId}', { params: { path: { lotId } } }))).lot
    .lotNo;

export type TraceTree = ForwardTree | BackwardTree;

export const useTraceTree = (
  direction: TraceDirection,
  plantId: number | null,
  lotId: number | null,
  serialNo: string | null,
) => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: traceTreeKeys.tree(direction, plantId ?? 0, lotId ?? 0, serialNo),
    enabled: plantId !== null && lotId !== null,
    queryFn: ({ signal }): Promise<TraceTree> =>
      direction === 'FORWARD'
        ? runRequest(() =>
            client.GET('/trace/forward-tree', {
              params: { query: { plantId: plantId ?? 0, lotId: lotId ?? 0 } },
              signal,
            }),
          )
        : runRequest(() =>
            client.GET('/trace/backward-tree', {
              params: {
                query: {
                  plantId: plantId ?? 0,
                  lotId: lotId ?? 0,
                  ...(serialNo === null ? {} : { serialNo }),
                },
              },
              signal,
            }),
          ),
  });
};

export const useCodeNames = (group: string): ((code: string) => string) => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: traceTreeKeys.codes(group),
    staleTime: 5 * 60_000,
    queryFn: async (context) => {
      const data = await fetchCodeValueList(context, client, {
        codeGroupCode: group,
        includeInactive: true,
      });
      return new Map(data.items.map((value) => [value.code, codeValueName(group, value)]));
    },
  });
  return useMemo(() => {
    const names = query.data;
    return (code: string) => names?.get(code) ?? code;
  }, [query.data]);
};

export const LOT_STATUS_GROUP = 'LOT_STATUS';
export const WORK_ORDER_STATUS_GROUP = 'WORK_ORDER_STATUS';
export const IQC_JUDGMENT_GROUP = 'INSPECTION_RESULT_OVERALL_JUDGMENT';

export type PartnerRole = 'SUPPLIER' | 'CUSTOMER';

export const partnerRoleOf = (direction: TraceDirection): PartnerRole =>
  direction === 'FORWARD' ? 'SUPPLIER' : 'CUSTOMER';

export const usePartnerLabel = (id: number | null, role: PartnerRole): string => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: traceTreeKeys.partners(role),
    enabled: id !== null,
    staleTime: 5 * 60_000,
    queryFn: async ({ signal }) => {
      const all = await fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/mdm/partners', {
            params: { query: { roleTypeCode: role, includeInactive: true, page, size } },
            signal,
          }),
        ),
      );
      return new Map(
        all.items.map((partner) => [
          partner.partnerId,
          named(partner.partnerName, partner.partnerCode),
        ]),
      );
    },
  });
  return id === null ? '' : (query.data?.get(id) ?? '');
};
