import { useQueries } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import type { PickedLot } from './types';

export interface LotCandidate {
  lotId: number;
  lotNo: string;
  held: boolean;
  expiryDate: string | null;
}

export interface LotCandidateResult {
  items: LotCandidate[];
  isError: boolean;
  isLoading: boolean;
}

const lotCandidateKeys = {
  forLot: (itemId: number, lotNo: string) =>
    ['shipment-processing-lookups', 'lots', itemId, lotNo] as const,
};

export const useLotCandidatesByItem = (
  itemIds: readonly number[],
  pickedLots: Readonly<Record<number, readonly PickedLot[]>>,
): Record<number, LotCandidateResult> => {
  const { client } = useApiClient();
  const uniqueIds = [...new Set(itemIds)];
  const targets = uniqueIds.flatMap((itemId) =>
    [...new Set((pickedLots[itemId] ?? []).map((lot) => lot.lotNo))].map((lotNo) => ({
      itemId,
      lotNo,
    })),
  );

  const queries = useQueries({
    queries: targets.map(({ itemId, lotNo }) => ({
      queryKey: lotCandidateKeys.forLot(itemId, lotNo),
      queryFn: ({ signal }) =>
        runRequest(() =>
          client.GET('/trace/lots', {
            params: { query: { itemId, lotNo, heldOnly: false, page: 1, size: 1 } },
            signal,
          }),
        ),
    })),
  });

  const result: Record<number, LotCandidateResult> = {};

  for (const itemId of uniqueIds) {
    const own = queries.filter((_, index) => targets[index]?.itemId === itemId);

    result[itemId] = {
      items: own.flatMap(
        (query) =>
          query.data?.items.map((lot) => ({
            lotId: lot.lotId,
            lotNo: lot.lotNo,
            held: lot.held ?? false,
            expiryDate: lot.expiryDate ?? null,
          })) ?? [],
      ),
      isError: own.some((query) => query.isError),
      isLoading: own.some((query) => query.isPending),
    };
  }

  return result;
};
