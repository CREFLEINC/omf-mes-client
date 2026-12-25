import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages, PAGE_SIZE } from '../../patterns/fetch-all-pages';
import { runRequest } from '../../patterns/request';
import type { PickingOrder } from '../pop-home/issue-requests';

const REFRESH_MS = 60_000;
const OPEN_PAGES = 25;
const DONE_PAGES = 5;

export const DONE_LIMIT = DONE_PAGES * PAGE_SIZE;

export const issueRequestKeys = {
  all: ['pop-issue-requests'] as const,
  list: (warehouseId: number | null, isDone: boolean) =>
    ['pop-issue-requests', 'list', warehouseId, isDone] as const,
  detail: (pickingOrderId: number | null) =>
    ['pop-issue-requests', 'detail', pickingOrderId] as const,
};

export const useRequestList = (warehouseId: number | null, isDone: boolean, isWanted: boolean) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: issueRequestKeys.list(warehouseId, isDone),
    enabled: isWanted && warehouseId !== null,
    refetchInterval: REFRESH_MS,
    queryFn: async (): Promise<{ orders: PickingOrder[]; truncated: boolean }> => {
      if (warehouseId === null) throw new Error('단말 창고를 알기 전에는 조회하지 않습니다.');

      const { items, truncated } = await fetchAllPages(
        (page, size) =>
          runRequest(() =>
            client.GET('/logistics/picking-orders', {
              params: {
                query: { statusCode: isDone ? 'POSTED' : 'REGISTERED', warehouseId, page, size },
              },
            }),
          ),
        { maxPages: isDone ? DONE_PAGES : OPEN_PAGES },
      );

      return {
        orders: items.filter((each) => each.sourceDocumentTypeCode === 'MATERIAL_ISSUE_REQUEST'),
        truncated,
      };
    },
  });
};

export const useRequestDetail = (pickingOrderId: number | null) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: issueRequestKeys.detail(pickingOrderId),
    enabled: pickingOrderId !== null,
    refetchInterval: REFRESH_MS,
    queryFn: async () => {
      if (pickingOrderId === null) throw new Error('요청을 고르기 전에는 조회하지 않습니다.');

      return runRequest(() =>
        client.GET('/logistics/picking-orders/{pickingOrderId}', {
          params: { path: { pickingOrderId } },
        }),
      );
    },
  });
};
