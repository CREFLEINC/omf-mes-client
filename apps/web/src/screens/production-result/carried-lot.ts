import type { ApiClient, components } from '@omf-mes/api-client';
import { useQueries } from '@tanstack/react-query';
import { useCallback } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import { runRequest } from '../../patterns/request';
import { RESULT_PAGE_SIZE } from './result-page-size';

type Lot = components['schemas']['Lot'];

export interface AllocatedResult {
  lotAllocations?: readonly { lotId: number; allocatedQty: number }[];
}

export const CARRIED_LOT_KEY = ['production-carried-lot'] as const;

export interface CarriedLot {
  lot: Lot;
  carriedQty: number;
}

export interface CarriedLots {
  byId: ReadonlyMap<number, CarriedLot>;
  isPending: boolean;
  isError: boolean;
  retry: () => void;
}

const roundQty = (qty: number): number => Math.round(qty * 1e6) / 1e6;

export const isCarriedLot = (
  lot: Pick<Lot, 'sourceWorkOrder'> | null | undefined,
  workOrderId: number | null,
): boolean => {
  const source = lot?.sourceWorkOrder ?? null;

  return source !== null && workOrderId !== null && source.workOrderId !== workOrderId;
};

export const ownQtyOnLot = (results: readonly AllocatedResult[], lotId: number): number =>
  roundQty(
    results
      .flatMap((result) => result.lotAllocations ?? [])
      .filter((allocation) => allocation.lotId === lotId)
      .reduce((sum, allocation) => sum + allocation.allocatedQty, 0),
  );

export const carriedQtyOf = (lotGoodQty: number, ownQty: number): number =>
  Math.max(0, roundQty(lotGoodQty - ownQty));

export const addedQtyOf = (totalQty: number | null, carriedQty: number): number | null =>
  totalQty === null ? null : roundQty(totalQty - carriedQty);

export const foreignLotIds = (
  results: readonly AllocatedResult[],
  ownLots: readonly { lotId: number }[],
): number[] => {
  const own = new Set(ownLots.map((lot) => lot.lotId));
  const used = results.flatMap((result) =>
    (result.lotAllocations ?? []).map((allocation) => allocation.lotId),
  );

  return [...new Set(used)].filter((lotId) => !own.has(lotId));
};

export const isFilledOpenLot = (
  lot: Pick<Lot, 'initialQty' | 'completedAt' | 'lifecycleStatusCode'> & {
    progress?: { goodQty: number };
  },
): boolean =>
  lot.lifecycleStatusCode === 'ACTIVE' &&
  (lot.completedAt ?? null) === null &&
  (lot.progress?.goodQty ?? 0) >= lot.initialQty;

export const fetchFilledCarriedLot = async (
  client: ApiClient['client'],
  workOrderId: number,
  signal: AbortSignal,
): Promise<Lot | null> => {
  const results = await runRequest(() =>
    client.GET('/production/production-results', {
      params: { query: { workOrderId, latestOnly: true, page: 1, size: RESULT_PAGE_SIZE } },
      signal,
    }),
  );
  if (!results.items.some((result) => (result.lotAllocations ?? []).length > 0)) return null;

  const ownLots = await fetchAllPages((page, size) =>
    runRequest(() =>
      client.GET('/trace/lots', { params: { query: { workOrderId, page, size } }, signal }),
    ),
  );
  const details = await Promise.all(
    foreignLotIds(results.items, ownLots.items).map((lotId) =>
      runRequest(() =>
        client.GET('/trace/lots/{lotId}', {
          params: { path: { lotId }, query: { withProgress: true } },
          signal,
        }),
      ),
    ),
  );

  return (
    details
      .map((detail) => detail.lot)
      .filter((lot) => isCarriedLot(lot, workOrderId) && isFilledOpenLot(lot))
      .sort((a, b) => a.lotId - b.lotId)[0] ?? null
  );
};

const useFetchCarriedLot = () => {
  const { client } = useApiClient();

  return useCallback(
    async (workOrderId: number, lotId: number, signal: AbortSignal): Promise<CarriedLot> => {
      const [results, detail] = await Promise.all([
        runRequest(() =>
          client.GET('/production/production-results', {
            params: { query: { workOrderId, latestOnly: true, page: 1, size: RESULT_PAGE_SIZE } },
            signal,
          }),
        ),
        runRequest(() =>
          client.GET('/trace/lots/{lotId}', {
            params: { path: { lotId }, query: { withProgress: true } },
            signal,
          }),
        ),
      ]);

      return {
        lot: detail.lot,
        carriedQty: carriedQtyOf(
          detail.lot.progress?.goodQty ?? 0,
          ownQtyOnLot(results.items, lotId),
        ),
      };
    },
    [client],
  );
};

export const useCarriedLots = (
  workOrderId: number | null,
  lotIds: readonly number[],
): CarriedLots => {
  const fetchCarriedLot = useFetchCarriedLot();

  return useQueries({
    queries: (workOrderId === null ? [] : lotIds).map((lotId) => ({
      queryKey: [...CARRIED_LOT_KEY, workOrderId, lotId] as const,
      staleTime: Infinity,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchCarriedLot(workOrderId ?? 0, lotId, signal),
    })),
    combine: (answers) => ({
      byId: new Map(
        answers.flatMap((answer) =>
          answer.data === undefined ? [] : [[answer.data.lot.lotId, answer.data] as const],
        ),
      ),
      isPending: answers.some((answer) => answer.isPending),
      isError: answers.some((answer) => answer.isError),
      retry: () => {
        for (const answer of answers) if (answer.isError) void answer.refetch();
      },
    }),
  });
};
