import { createIdempotencyKey, type components } from '@omf-mes/api-client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { plantToday } from '../../patterns/plant-time';
import { keepWhilePaging, type PcPageAt } from '../../patterns/pop-pc';
import { withinScanTimeout } from '../../patterns/pop-scan-timeout';
import { runRequest } from '../../patterns/request';
import type { Period } from '../pop-work-history/period';

export type SplitLookup = components['schemas']['ProductLotSplitLookup'];
export type SplitLookupLocation = SplitLookup['locations'][number];
export type SplitBlock = components['schemas']['ProductLotSplitBlock'];
export type SplitResult = components['schemas']['ProductLotSplitResult'];
type SplitRequest = components['schemas']['ProductLotSplitCreate'];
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
      withinScanTimeout((signal) =>
        runRequest(() =>
          client.GET('/logistics/product-lot-splits:lookup', {
            params: { query: { lotNo } },
            signal,
          }),
        ),
      ),
  });
};

export const useSplitQueue = (
  enabled: boolean,
  { page, size }: PcPageAt,
  dates: Period | null = null,
) => {
  const { client } = useApiClient();
  const listKey = [...productLotSplitKeys.queue, dates?.from ?? null, dates?.to ?? null];

  return useQuery({
    queryKey: [...listKey, page, size],
    enabled,
    placeholderData: keepWhilePaging(listKey),
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/logistics/product-lot-splits', {
          params: {
            query: {
              status: 'UNCONFIRMED',
              ...(dates === null ? {} : { splitDateFrom: dates.from, splitDateTo: dates.to }),
              page,
              size,
            },
          },
          signal,
        }),
      ),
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
  const attempt = useRef<{ target: string; key: string; body: SplitRequest } | null>(null);

  const requestFor = (input: SplitInput): { key: string; body: SplitRequest } => {
    const target = `${String(input.lotId)}:${String(input.locationId)}:${String(input.qty)}`;
    if (attempt.current === null || attempt.current.target !== target) {
      const now = new Date();
      attempt.current = {
        target,
        key: createIdempotencyKey(),
        body: {
          lotId: input.lotId,
          locationId: input.locationId,
          qty: input.qty,
          businessDate: plantToday(now),
          occurredAt: now.toISOString(),
        },
      };
    }
    return attempt.current;
  };

  const mutation = useMutation({
    mutationFn: (input: SplitInput): Promise<SplitResult> => {
      const { key, body } = requestFor(input);

      return runRequest(() =>
        client.POST('/logistics/product-lot-splits', {
          params: {
            header: { 'Idempotency-Key': key, 'X-Worker-No': input.workerNo },
          },
          body,
        }),
      );
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: productLotSplitKeys.queue });
    },
  });

  return {
    ...mutation,
    dropAttempt: (): void => {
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
