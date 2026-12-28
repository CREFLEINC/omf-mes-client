import type { PickingOrderProgress } from '@omf-mes/api-client';
import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { keepWhilePaging, type PcPageAt } from '../../patterns/pop-pc';
import { runRequest } from '../../patterns/request';
import type { Period } from '../pop-work-history/period';
import type { ListedOrder } from './model';

const REFRESH_MS = 60_000;

export const SEARCH_MAX_LENGTH = 100;

export interface RequestCriteria {
  progress: PickingOrderProgress;
  due: Period | null;
  lineQ: string;
  itemQ: string;
  q: string;
}

export const issueRequestKeys = {
  all: ['pop-issue-requests'] as const,
  list: (warehouseId: number | null, { progress, due, lineQ, itemQ, q }: RequestCriteria) =>
    [
      'pop-issue-requests',
      'list',
      warehouseId,
      progress,
      due?.from,
      due?.to,
      lineQ,
      itemQ,
      q,
    ] as const,
};

export const useRequestList = (
  warehouseId: number | null,
  { progress, due, lineQ, itemQ, q }: RequestCriteria,
  { page, size }: PcPageAt,
) => {
  const { client } = useApiClient();
  const listKey = issueRequestKeys.list(warehouseId, { progress, due, lineQ, itemQ, q });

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
              warehouseId,
              sourceDocumentTypeCode: 'MATERIAL_ISSUE_REQUEST',
              progress,
              ...(due === null ? {} : { dueFrom: due.from, dueTo: due.to }),
              ...(lineQ === '' ? {} : { lineQ }),
              ...(itemQ === '' ? {} : { itemQ }),
              ...(q === '' ? {} : { q }),
              sort: 'due',
              page,
              size,
            },
          },
          signal,
        }),
      );

      return { orders: data.items as ListedOrder[], total: data.page.total };
    },
  });
};
