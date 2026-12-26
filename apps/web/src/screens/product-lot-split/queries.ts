import { createIdempotencyKey, type components } from '@omf-mes/api-client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { plantToday } from '../../patterns/plant-time';
import { keepWhilePaging, type PcPageAt } from '../../patterns/pop-pc';
import { runRequest } from '../../patterns/request';
import { fetchAllPages } from '../../patterns/fetch-all-pages';

export type SplitLookup = components['schemas']['ProductLotSplitLookup'];
export type SplitLookupLocation = SplitLookup['locations'][number];
export type SplitBlock = components['schemas']['ProductLotSplitBlock'];
export type SplitResult = components['schemas']['ProductLotSplitResult'];
export type ProductLotSplit = components['schemas']['ProductLotSplit'];
type DocumentIssue = components['schemas']['DocumentIssue'];

export const productLotSplitKeys = {
  all: ['product-lot-split'] as const,
  queue: ['product-lot-split', 'queue'] as const,
};

export const FIRST_QUEUE_PAGE: PcPageAt = { page: 1, size: 200 };

export const useSplitLookup = () => {
  const { client } = useApiClient();

  return useMutation({
    mutationFn: (lotNo: string): Promise<SplitLookup> =>
      runRequest(() =>
        client.GET('/logistics/product-lot-splits:lookup', { params: { query: { lotNo } } }),
      ),
  });
};

export const useSplitQueue = (enabled: boolean, { page, size }: PcPageAt, isAll = false) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: [...productLotSplitKeys.queue, ...(isAll ? ['all'] : [page, size])],
    enabled,
    placeholderData: isAll ? undefined : keepWhilePaging(productLotSplitKeys.queue),
    queryFn: async () => {
      const fetchPage = (pageNo: number, pageSize: number) =>
        runRequest(() =>
          client.GET('/logistics/product-lot-splits', {
            params: { query: { status: 'UNCONFIRMED', page: pageNo, size: pageSize } },
          }),
        );

      if (!isAll) return fetchPage(page, size);

      let unconfirmedCount = 0;
      const all = await fetchAllPages(async (pageNo, pageSize) => {
        const data = await fetchPage(pageNo, pageSize);

        unconfirmedCount = data.unconfirmedCount;

        return data;
      });

      return { ...all, unconfirmedCount };
    },
  });
};

export interface SplitInput {
  lotId: number;
  locationId: number;
  qty: number;
  workerNo: string;
}

export const useCreateSplit = () => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const attempt = useRef<{ target: string; key: string } | null>(null);

  const keyFor = (input: SplitInput): string => {
    const target = `${String(input.lotId)}:${String(input.locationId)}:${String(input.qty)}`;
    if (attempt.current === null || attempt.current.target !== target) {
      attempt.current = { target, key: createIdempotencyKey() };
    }
    return attempt.current.key;
  };

  const mutation = useMutation({
    mutationFn: (input: SplitInput): Promise<SplitResult> => {
      const now = new Date();

      return runRequest(() =>
        client.POST('/logistics/product-lot-splits', {
          params: {
            header: { 'Idempotency-Key': keyFor(input), 'X-Worker-No': input.workerNo },
          },
          body: {
            lotId: input.lotId,
            locationId: input.locationId,
            qty: input.qty,
            businessDate: plantToday(now),
            occurredAt: now.toISOString(),
          },
        }),
      );
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: productLotSplitKeys.queue });
    },
  });

  return {
    ...mutation,
    resetKey: (): void => {
      attempt.current = null;
    },
  };
};

export interface ReissueInput {
  split: ProductLotSplit;
  reasonCode: string;
  printerName: string | null;
  workerNo: string;
}

export interface ReissuedLabels {
  parent: DocumentIssue;
  child: DocumentIssue;
}

export const useReissueSplitLabels = () => {
  const { client } = useApiClient();

  return useMutation({
    mutationFn: async (input: ReissueInput): Promise<ReissuedLabels> => {
      const { parentLot, childLot } = input.split;
      const data = await runRequest(() =>
        client.POST('/app/document-issues', {
          params: {
            header: { 'Idempotency-Key': createIdempotencyKey(), 'X-Worker-No': input.workerNo },
          },
          body: {
            documentTypeCode: 'PRODUCTION_LOT_LABEL',
            targets: [
              { targetTypeCode: 'LOT', targetId: parentLot.lotId },
              { targetTypeCode: 'LOT', targetId: childLot.lotId },
            ],
            reissueReasonCode: input.reasonCode,
            printerName: input.printerName,
          },
        }),
      );
      const issueOf = (lotId: number): DocumentIssue | undefined =>
        data.items.find((issue) => issue.target.targetId === lotId || issue.lotId === lotId);
      const parent = issueOf(parentLot.lotId);
      const child = issueOf(childLot.lotId);

      if (parent === undefined || child === undefined) {
        throw new Error('두 라벨의 발행 기록을 받지 못했습니다.');
      }

      return { parent, child };
    },
  });
};
