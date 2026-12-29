import type { components, InboundLotListQuery } from '@omf-mes/api-client';
import { useQuery, type QueryClient, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import type { MasterDataPlant } from '../../patterns/master-data-plant';
import { fetchPlantList } from '../../patterns/plant-list';
import { runRequest } from '../../patterns/request';
import type {
  Candidate,
  ReplacementCandidate,
  WorkRecordDetail,
  WorkRecordLot,
} from './forward-contract';
import type { CustomsCandidate } from '../erp-purchase-order/customs-clearance';
import type { View } from './types';

type Plant = components['schemas']['Plant'];

const ROOT = ['inbound-work-record'] as const;

export const workRecordKeys = {
  all: ROOT,
  plants: [...ROOT, 'plants'] as const,
  lists: [...ROOT, 'list'] as const,
  list: (view: View, plantId: number, from: string, to: string) =>
    [...ROOT, 'list', view, plantId, from, to] as const,
  detail: (inboundLotId: number) => [...ROOT, 'detail', inboundLotId] as const,
  candidates: (inboundLotId: number) => [...ROOT, 'candidates', inboundLotId] as const,
  customsCandidates: (inboundLotId: number, versionNo: number) =>
    [...ROOT, 'customs-candidates', inboundLotId, versionNo] as const,
  replacementCandidates: (inboundLotId: number) =>
    [...ROOT, 'replacement-candidates', inboundLotId] as const,
};

export const SIBLING_KEYS = [
  ['inbound-schedule'],
  ['inbound-progress'],
  ['inbound-unallocated'],
  ['erp-purchase-order', 'list'],
  ['erp-purchase-order', 'detail'],
] as const;

export const invalidateInboundSiblings = (queryClient: QueryClient): void => {
  for (const queryKey of SIBLING_KEYS) void queryClient.invalidateQueries({ queryKey });
};

export const usePlants = (enabled = true): UseQueryResult<Plant[]> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: workRecordKeys.plants,
    enabled,
    queryFn: async (context) =>
      (await fetchPlantList(context, client, { includeInactive: false })).items,
    select: (plants) =>
      plants
        .filter((plant) => plant.isActive)
        .sort((left, right) => left.plantCode.localeCompare(right.plantCode)),
  });
};

export const workRecordPlantIdOf = (
  scoped: Pick<MasterDataPlant, 'isChecking' | 'plantId'>,
  plants: readonly Plant[] | undefined,
): number | null => {
  if (scoped.isChecking) return null;
  if (scoped.plantId !== '') return Number(scoped.plantId);
  return plants?.[0]?.plantId ?? null;
};

export const viewQuery = (
  view: View,
): Pick<InboundLotListQuery, 'statusCode' | 'finalizable' | 'needsCheck' | 'erpSendModeCode'> => {
  switch (view) {
    case 'check':
      return { erpSendModeCode: 'ON_FINALIZE', needsCheck: true };
    case 'ready':
      return { erpSendModeCode: 'ON_FINALIZE', finalizable: true, needsCheck: false };
    case 'prog':
      return {
        erpSendModeCode: 'ON_FINALIZE',
        statusCode: ['RECEIVING', 'RECEIVED'],
        finalizable: false,
      };
    case 'final':
      return { erpSendModeCode: 'ON_FINALIZE', statusCode: ['FINALIZED'] };
  }
};

export interface WorkRecordList {
  items: WorkRecordLot[];
  truncated: boolean;
}

export const useWorkRecordList = (
  view: View,
  plantId: number | null,
  from: string,
  to: string,
): UseQueryResult<WorkRecordList> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: workRecordKeys.list(view, plantId ?? 0, from, to),
    enabled: plantId !== null,
    queryFn: async ({ signal }) => {
      const all = await fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/logistics/inbound-lots', {
            params: {
              query: {
                plantId: plantId ?? 0,
                receivingDateFrom: from,
                receivingDateTo: to,
                ...viewQuery(view),
                page,
                size,
              },
            },
            signal,
          }),
        ),
      );

      return { items: all.items, truncated: all.truncated };
    },
  });
};

export const useWorkRecordDetail = (
  inboundLotId: number | null,
): UseQueryResult<WorkRecordDetail> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: workRecordKeys.detail(inboundLotId ?? 0),
    enabled: inboundLotId !== null,
    staleTime: 0,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/logistics/inbound-lots/{inboundLotId}', {
          params: { path: { inboundLotId: inboundLotId as number } },
          signal,
        }),
      ),
  });
};

export const useAllocationCandidates = (
  inboundLotId: number | null,
  enabled: boolean,
): UseQueryResult<Candidate[]> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: workRecordKeys.candidates(inboundLotId ?? 0),
    enabled: inboundLotId !== null && enabled,
    staleTime: 0,
    queryFn: async ({ signal }) =>
      (
        await runRequest(() =>
          client.GET('/logistics/inbound-lots/{inboundLotId}/allocation-candidates', {
            params: { path: { inboundLotId: inboundLotId as number } },
            signal,
          }),
        )
      ).items,
  });
};

export const useReplacementCandidates = (
  inboundLotId: number,
  enabled: boolean,
): UseQueryResult<ReplacementCandidate[]> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: workRecordKeys.replacementCandidates(inboundLotId),
    enabled,
    staleTime: 0,
    queryFn: async ({ signal }) =>
      (
        await runRequest(() =>
          client.GET('/logistics/inbound-lots/{inboundLotId}/replacement-candidates', {
            params: { path: { inboundLotId } },
            signal,
          }),
        )
      ).items,
  });
};

export const useCustomsCandidates = (
  detail: WorkRecordDetail,
): UseQueryResult<ReadonlyMap<number, readonly CustomsCandidate[]>> => {
  const { client } = useApiClient();
  const orders = useAllocationCandidates(detail.inboundLotId, true);
  const missing = new Set(detail.customsMissing.map((line) => line.purchaseOrderLineId));
  const orderIds = [
    ...new Set(
      (orders.data ?? [])
        .filter((line) => missing.has(line.purchaseOrderLineId))
        .map((line) => line.purchaseOrderId),
    ),
  ];
  return useQuery({
    queryKey: workRecordKeys.customsCandidates(detail.inboundLotId, detail.versionNo),
    enabled: orders.isSuccess,
    queryFn: async ({ signal }) => {
      const results = await Promise.all(
        orderIds.map((purchaseOrderId) =>
          runRequest(() =>
            client.POST(
              '/integration/erp-sync/purchase-orders/{purchaseOrderId}/customs-clearances:fetch',
              { params: { path: { purchaseOrderId } }, signal },
            ),
          ),
        ),
      );
      return new Map(
        results.flatMap((result) =>
          result.lines.map((line) => [line.purchaseOrderLineId, line.candidates] as const),
        ),
      );
    },
  });
};
