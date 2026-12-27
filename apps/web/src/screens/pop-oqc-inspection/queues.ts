import type { OqcWorkState } from '@omf-mes/api-client';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { usePcPage, type PcPageAt } from '../../patterns/pop-pc';
import { runRequest } from '../../patterns/request';
import { FIXED_AXES } from '../oqc-inspection/filters';
import { oqcInspectionKeys, useInspectionQueue } from '../oqc-inspection/queries';
import { isJudgedOpen } from '../oqc-inspection/shipment-oqc';
import { toInspectionQueueResult, type InspectionQueueRow } from '../oqc-inspection/types';
import { useDoneQueue } from './queries';
import { isUnjudgeable } from './queue-list';

const PENDING_SIZE = 200;

export type QueueView = 'pending' | 'done';

export interface OqcQueue {
  view: QueueView;
  setView: (next: QueueView) => void;
  rows: InspectionQueueRow[];
}

export const useTouchQueue = () => {
  const [view, setView] = useState<QueueView>('pending');
  const pendingQueue = useInspectionQueue({
    inspectionTypeCode: FIXED_AXES.inspectionTypeCode,
    pendingOnly: true,
    page: 1,
    size: PENDING_SIZE,
  });
  const doneQueue = useDoneQueue(FIXED_AXES.inspectionTypeCode);
  const query = view === 'pending' ? pendingQueue : doneQueue;
  const pendingRows = pendingQueue.data?.rows ?? [];
  const unsortedWaiting = pendingRows.filter((row) => !isJudgedOpen(row));
  const waitingRows = [
    ...unsortedWaiting.filter((row) => !isUnjudgeable(row)),
    ...unsortedWaiting.filter(isUnjudgeable),
  ];
  const judgedRows = pendingRows.filter(isJudgedOpen);

  return {
    view,
    setView,
    rows: view === 'pending' ? waitingRows : [...judgedRows, ...(doneQueue.data?.rows ?? [])],
    query,
    viewCount: {
      pending: waitingRows.length,
      done: judgedRows.length + (doneQueue.data?.total ?? 0),
    },
    loadMore: (): void => {
      if (view !== 'done') return;
      if (doneQueue.hasNextPage && !doneQueue.isFetching && !doneQueue.isError)
        void doneQueue.fetchNextPage();
    },
    retry: (): void => {
      void (view === 'done' && doneQueue.isFetchNextPageError
        ? doneQueue.fetchNextPage()
        : query.refetch());
    },
  };
};

const STATE_OF: Record<QueueView, OqcWorkState> = { pending: 'WAITING', done: 'DONE' };

const useQueuePage = (view: QueueView, { page, size }: PcPageAt) => {
  const { client } = useApiClient();
  const { inspectionTypeCode } = FIXED_AXES;
  const oqcWorkState = STATE_OF[view];

  return useQuery({
    queryKey: [
      ...oqcInspectionKeys.queues(),
      'pop-pages',
      inspectionTypeCode,
      oqcWorkState,
      page,
      size,
    ],
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/quality/inspection-requests', {
          params: { query: { inspectionTypeCode, oqcWorkState, page, size } },
          signal,
        }),
      );

      return { rows: toInspectionQueueResult(data).rows, counts: data.workStateCounts };
    },
  });
};

export const usePagedQueue = (onPageChange: () => void) => {
  const [view, setView] = useState<QueueView>('pending');
  const page = usePcPage(view, onPageChange);
  const { data, isPending, isPlaceholderData, isError, refetch } = useQueuePage(view, page);
  const counts = data?.counts;

  return {
    view,
    setView,
    rows: data === undefined || isPlaceholderData ? [] : data.rows,
    viewCount: counts === undefined ? null : { pending: counts.waiting, done: counts.done },
    page,
    isLoading: isPending || isPlaceholderData,
    isError,
    retry: (): void => {
      void refetch();
    },
  };
};
