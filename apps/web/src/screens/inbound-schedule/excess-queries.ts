import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import { useMasterDataPlant } from '../../patterns/master-data-plant';
import { ApiRequestError, runRequest } from '../../patterns/request';
import {
  candidateOfLine,
  candidateOfLot,
  isLinkableLot,
  NO_ORDER_EXCEPTION_TYPES,
  rowOfLine,
  rowOfLot,
  type ExcessCandidateRow,
  type ExcessLot,
  type ExcessRow,
  type UnallocatedListResult,
  type UnallocatedQuery,
} from './excess-types';
import { usePlantOptions } from './lookups';
import { exactQty } from './qty';
import { progressKeys } from './progress-queries';
import { scheduleKeys } from './queries';

export const EXCESS_PAGE_SIZE = 200;

export const excessKeys = {
  all: ['inbound-unallocated'] as const,
  list: (query: UnallocatedQuery) => ['inbound-unallocated', 'list', query] as const,
  lots: (plantIds: readonly number[]) => ['inbound-unallocated', 'lots', plantIds] as const,
  candidates: (key: string | null) => ['inbound-unallocated', 'candidates', key] as const,
};

export const isExcessUnavailable = (error: unknown): boolean =>
  error instanceof ApiRequestError && (error.httpStatus === 403 || error.httpStatus === 404);

export const useUnallocatedLines = (
  query: UnallocatedQuery,
  enabled = true,
): UseQueryResult<UnallocatedListResult> => {
  const { client } = useApiClient();
  const fullQuery: UnallocatedQuery = {
    ...query,
    excludeExceptionTypeCode: [...NO_ORDER_EXCEPTION_TYPES],
  };

  return useQuery({
    queryKey: excessKeys.list(fullQuery),
    enabled,
    retry: (count, error) => !isExcessUnavailable(error) && count < 2,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/logistics/inbound-unallocated', { params: { query: fullQuery }, signal }),
      ),
  });
};

const NO_PLANTS: readonly number[] = [];

const useExcessPlantIds = (): { plantIds: readonly number[]; isPending: boolean } => {
  const scoped = useMasterDataPlant();
  const plants = usePlantOptions();
  if (scoped.isChecking) return { plantIds: NO_PLANTS, isPending: true };
  if (scoped.plantIds !== null) {
    return { plantIds: [...scoped.plantIds].sort((a, b) => a - b), isPending: false };
  }
  if (plants.isLoading) return { plantIds: NO_PLANTS, isPending: true };

  return {
    plantIds: plants.entries.filter((entry) => entry.isActive).map((entry) => Number(entry.value)),
    isPending: false,
  };
};

export const useExcessLots = (enabled = true): UseQueryResult<ExcessLot[]> => {
  const { client } = useApiClient();
  const { plantIds, isPending } = useExcessPlantIds();

  return useQuery({
    queryKey: excessKeys.lots(plantIds),
    enabled: enabled && !isPending,
    retry: (count, error) => !isExcessUnavailable(error) && count < 2,
    queryFn: async ({ signal }) => {
      const perPlant = await Promise.all(
        plantIds.map(
          async (plantId) =>
            (
              await fetchAllPages((page, size) =>
                runRequest(() =>
                  client.GET('/logistics/inbound-lots', {
                    params: {
                      query: {
                        plantId,
                        statusCode: ['RECEIVED'],
                        erpSendModeCode: 'ON_FINALIZE',
                        hasUnallocated: true,
                        page,
                        size,
                      },
                    },
                    signal,
                  }),
                ),
              )
            ).items,
        ),
      );

      return perPlant.flat().filter(isLinkableLot);
    },
  });
};

export interface ExcessRowsResult {
  rows: ExcessRow[] | undefined;
  lineTotal: number;
  lineShown: number;
  isPending: boolean;
  isError: boolean;
  error: unknown;
  refetch: () => void;
}

const byReceiptDesc = (left: ExcessRow, right: ExcessRow): number =>
  (right.receiptDate ?? right.receiptDatetime ?? '').localeCompare(
    left.receiptDate ?? left.receiptDatetime ?? '',
  );

export const useExcessRows = (enabled = true): ExcessRowsResult => {
  const lines = useUnallocatedLines({ size: EXCESS_PAGE_SIZE }, enabled);
  const lots = useExcessLots(enabled);
  const lineRows = lines.data?.items.map(rowOfLine);
  const lotRows = lots.data?.map(rowOfLot);
  const settled = (lines.isSuccess || lines.isError) && (lots.isSuccess || lots.isError);
  const failed = lots.isError
    ? lots
    : lines.isError && !isExcessUnavailable(lines.error)
      ? lines
      : null;

  return {
    rows:
      settled && failed === null
        ? [...(lotRows ?? []), ...(lineRows ?? [])].sort(byReceiptDesc)
        : undefined,
    lineTotal: lines.data?.page.total ?? 0,
    lineShown: lines.data?.items.length ?? 0,
    isPending: !settled,
    isError: failed !== null,
    error: failed?.error ?? null,
    refetch: () => {
      void lines.refetch();
      void lots.refetch();
    },
  };
};

export const useExcessCandidates = (
  row: ExcessRow | null,
): UseQueryResult<ExcessCandidateRow[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: excessKeys.candidates(
      row === null ? null : `${row.key}:${String(row.unallocatedQty)}`,
    ),
    enabled: row !== null,
    staleTime: 0,
    queryFn: async ({ signal }) => {
      if (row === null) throw new Error('초과분을 고르기 전에는 후보를 조회하지 않습니다.');
      if (row.source === 'lot') {
        const result = await runRequest(() =>
          client.GET('/logistics/inbound-lots/{inboundLotId}/allocation-candidates', {
            params: { path: { inboundLotId: row.id } },
            signal,
          }),
        );

        return result.items
          .map((candidate) => candidateOfLot(candidate, row.unallocatedQty))
          .filter((candidate) => candidate.roomQty > 0);
      }
      const result = await runRequest(() =>
        client.GET(
          '/logistics/inbound-receipt-lines/{inboundReceiptLineId}/allocation-candidates',
          {
            params: { path: { inboundReceiptLineId: row.id } },
            signal,
          },
        ),
      );

      return result.items.map(candidateOfLine);
    },
  });
};

export interface LinkVariables {
  row: ExcessRow;
  purchaseOrderLineId: number;
  qty: number;
}

export const ERP_PURCHASE_ORDER_KEYS = [
  ['erp-purchase-order', 'list'],
  ['erp-purchase-order', 'detail'],
] as const;

const useInvalidateAfterLink = (): (() => Promise<void>) => {
  const queryClient = useQueryClient();

  return async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: excessKeys.all }),
      queryClient.invalidateQueries({ queryKey: scheduleKeys.all }),
      queryClient.invalidateQueries({ queryKey: progressKeys.all }),
      queryClient.invalidateQueries({ queryKey: ['inbound-work-record'] }),
      ...ERP_PURCHASE_ORDER_KEYS.map((queryKey) => queryClient.invalidateQueries({ queryKey })),
    ]);
  };
};

export const lotAllocationsAfterLink = (
  row: ExcessRow,
  purchaseOrderLineId: number,
  qty: number,
): { purchaseOrderLineId: number; qty: number }[] => {
  const kept = row.allocations.map((allocation) => ({
    purchaseOrderLineId: allocation.purchaseOrderLineId,
    qty:
      allocation.purchaseOrderLineId === purchaseOrderLineId
        ? exactQty((to) => to(allocation.qty) + to(qty))
        : allocation.qty,
  }));

  return kept.some((allocation) => allocation.purchaseOrderLineId === purchaseOrderLineId)
    ? kept
    : [...kept, { purchaseOrderLineId, qty }];
};

export const useLinkExcess = (): UseMutationResult<unknown, Error, LinkVariables> => {
  const { client } = useApiClient();
  const invalidate = useInvalidateAfterLink();

  return useMutation({
    mutationFn: async ({ row, purchaseOrderLineId, qty }: LinkVariables): Promise<unknown> =>
      row.source === 'lot'
        ? runRequest(() =>
            client.PUT('/logistics/inbound-lots/{inboundLotId}/po-allocations', {
              params: { path: { inboundLotId: row.id } },
              body: {
                versionNo: row.versionNo ?? 0,
                allocations: lotAllocationsAfterLink(row, purchaseOrderLineId, qty),
              },
            }),
          )
        : runRequest(() =>
            client.POST('/logistics/inbound-receipt-lines/{inboundReceiptLineId}/allocations', {
              params: { path: { inboundReceiptLineId: row.id } },
              body: { purchaseOrderLineId, qty },
            }),
          ),
    onSuccess: invalidate,
  });
};
