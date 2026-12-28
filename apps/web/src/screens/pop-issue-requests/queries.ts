import type { PickingOrderProgress, PickingProgressCounts } from '@omf-mes/api-client';
import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { keepWhilePaging, type PcPageAt } from '../../patterns/pop-pc';
import { runRequest } from '../../patterns/request';
import type { Period } from '../pop-work-history/period';
import type { RequestDirection } from './model';

const REFRESH_MS = 60_000;

export const SEARCH_MAX_LENGTH = 100;

export interface RequestCriteria {
  direction: RequestDirection;
  progress: PickingOrderProgress;
  due: Period | null;
  lineQ: string;
  q: string;
}

export const issueRequestKeys = {
  all: ['pop-issue-requests'] as const,
  list: (warehouseId: number | null, { direction, progress, due, lineQ, q }: RequestCriteria) =>
    [
      'pop-issue-requests',
      'list',
      warehouseId,
      direction,
      progress,
      due?.from,
      due?.to,
      lineQ,
      q,
    ] as const,
  detail: (pickingOrderId: number | null) =>
    ['pop-issue-requests', 'detail', pickingOrderId] as const,
};

export const useRequestList = (
  warehouseId: number | null,
  criteria: RequestCriteria,
  { page, size }: PcPageAt,
) => {
  const { client } = useApiClient();
  const { direction, progress, due, lineQ, q } = criteria;
  const listKey = issueRequestKeys.list(warehouseId, criteria);

  return useQuery({
    queryKey: [...listKey, page, size],
    enabled: warehouseId !== null,
    refetchInterval: REFRESH_MS,
    placeholderData: keepWhilePaging(listKey),
    queryFn: async ({ signal }) => {
      if (warehouseId === null) throw new Error('단말 창고를 알기 전에는 조회하지 않습니다.');

      const data = await runRequest(() =>
        client.GET('/logistics/picking-orders', {
          params: {
            query: {
              ...(direction === 'INCOMING' ? { toWarehouseId: warehouseId } : { warehouseId }),
              ...(direction === 'LINE' ? {} : { withProgressCounts: true }),
              sourceDocumentTypeCode: 'MATERIAL_ISSUE_REQUEST',
              progress,
              ...(due === null ? {} : { dueFrom: due.from, dueTo: due.to }),
              ...(lineQ === '' ? {} : { lineQ }),
              ...(q === '' ? {} : { q }),
              sort: 'due',
              page,
              size,
            },
          },
          signal,
        }),
      );

      const { progressCounts } = data as { progressCounts?: PickingProgressCounts };

      return { orders: data.items, total: data.page.total, progressCounts };
    },
  });
};

export const useRequestDetail = (pickingOrderId: number | null) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: issueRequestKeys.detail(pickingOrderId),
    enabled: pickingOrderId !== null,
    refetchInterval: REFRESH_MS,
    queryFn: async ({ signal }) => {
      if (pickingOrderId === null) throw new Error('요청을 고르기 전에는 조회하지 않습니다.');

      return runRequest(() =>
        client.GET('/logistics/picking-orders/{pickingOrderId}', {
          params: { path: { pickingOrderId } },
          signal,
        }),
      );
    },
  });
};
