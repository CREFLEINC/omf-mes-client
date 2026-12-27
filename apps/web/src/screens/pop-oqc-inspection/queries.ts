import { useInfiniteQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import { oqcInspectionKeys } from '../oqc-inspection/queries';
import { toInspectionQueueResult, type InspectionQueueResult } from '../oqc-inspection/types';

export const DONE_SIZE = 30;

export const useDoneQueue = (inspectionTypeCode: string) => {
  const { client } = useApiClient();

  return useInfiniteQuery({
    queryKey: [...oqcInspectionKeys.queues(), 'pop-done', inspectionTypeCode] as const,
    initialPageParam: 1,
    queryFn: ({ pageParam, signal }): Promise<InspectionQueueResult> =>
      runRequest(() =>
        client.GET('/quality/inspection-requests', {
          params: {
            query: {
              inspectionTypeCode,
              pendingOnly: false,
              statusCode: 'COMPLETED',
              page: pageParam,
              size: DONE_SIZE,
            },
          },
          signal,
        }),
      ).then(toInspectionQueueResult),
    getNextPageParam: (last, pages) =>
      last.rows.length > 0 && pages.length * DONE_SIZE < last.page.total
        ? pages.length + 1
        : undefined,
    select: ({ pages }) => ({
      rows: [
        ...new Map(
          pages.flatMap((page) => page.rows).map((row) => [row.inspectionRequestId, row] as const),
        ).values(),
      ],
      total: pages.at(-1)?.page.total ?? 0,
    }),
  });
};
