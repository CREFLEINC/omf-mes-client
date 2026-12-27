import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import { runRequest } from '../../patterns/request';
import {
  toDefectTypes,
  toSessionViews,
  toWorkerResults,
  type DefectTypeRow,
  type SessionView,
  type WorkerResultRow,
} from './crew-model';
import type { ProgressListQuery, StatusCountQuery } from './filters';
import type { WorkOrder, WorkOrderListResponse, WorkOrderListSummary } from './types';

export const workOrderProgressKeys = {
  all: ['work-order-progress'] as const,
  list: (query: ProgressListQuery | null) =>
    ['work-order-progress', 'list', query === null ? null : { ...query }] as const,
  statusCounts: (query: StatusCountQuery | null) =>
    ['work-order-progress', 'status-counts', query === null ? null : { ...query }] as const,
  detail: (workOrderId: number | null) => ['work-order-progress', 'detail', workOrderId] as const,
  crew: (workOrderId: number | null) => ['work-order-progress', 'crew', workOrderId] as const,
};

export const useWorkOrderProgressList = (
  query: ProgressListQuery | null,
): UseQueryResult<WorkOrderListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workOrderProgressKeys.list(query),
    enabled: query !== null,
    queryFn: ({ signal }) => {
      if (query === null) throw new Error('기간이 막힌 채로는 목록을 조회하지 않습니다.');

      return runRequest(() => client.GET('/production/work-orders', { params: { query }, signal }));
    },
  });
};

export const useWorkOrderStatusCounts = (
  query: StatusCountQuery | null,
): UseQueryResult<WorkOrderListSummary | null> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workOrderProgressKeys.statusCounts(query),
    enabled: query !== null,
    queryFn: async ({ signal }) => {
      if (query === null)
        throw new Error('상태를 고르지 않았으면 상태별 건수를 따로 묻지 않습니다.');

      const data = await runRequest(() =>
        client.GET('/production/work-orders', { params: { query }, signal }),
      );

      return data.summary ?? null;
    },
  });
};

export const useWorkOrderDetail = (
  workOrderId: number | null,
  seed?: WorkOrder,
): UseQueryResult<WorkOrder> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workOrderProgressKeys.detail(workOrderId),
    enabled: workOrderId !== null,
    placeholderData: seed,
    queryFn: ({ signal }) => {
      if (workOrderId === null) throw new Error('고르기 전에는 상세를 조회하지 않습니다.');

      return runRequest(() =>
        client.GET('/production/work-orders/{workOrderId}', {
          params: { path: { workOrderId }, query: { withProgress: true } },
          signal,
        }),
      );
    },
  });
};

export interface WorkOrderCrew {
  sessions: SessionView[];
  workerResults: WorkerResultRow[];
  defectTypes: DefectTypeRow[];
  resultCount: number;
  sessionsTruncated: boolean;
  resultsTruncated: boolean;
}

export const useWorkOrderCrew = (workOrderId: number | null): UseQueryResult<WorkOrderCrew> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workOrderProgressKeys.crew(workOrderId),
    enabled: workOrderId !== null,
    queryFn: async ({ signal }) => {
      if (workOrderId === null) throw new Error('고르기 전에는 세션을 조회하지 않습니다.');

      const sessionsOf = (query: { open: boolean } | { includeEnded: true; withWorkers: true }) =>
        fetchAllPages((page, size) =>
          runRequest(() =>
            client.GET('/production/work-sessions', {
              params: { query: { workOrderId, ...query, page, size } },
              signal,
            }),
          ),
        );
      const [all, results] = await Promise.all([
        sessionsOf({ includeEnded: true, withWorkers: true }),
        fetchAllPages((page, size) =>
          runRequest(() =>
            client.GET('/production/production-results', {
              params: { query: { workOrderId, page, size } },
              signal,
            }),
          ),
        ),
      ]);
      const servedWorkers =
        all.items.length > 0 && all.items.every((session) => session.workers !== undefined);
      const closed = servedWorkers ? null : await sessionsOf({ open: false });
      const sessions = [...all.items, ...(closed?.items ?? [])];
      const workersOf = (workSessionId: number, active: boolean) =>
        runRequest(() =>
          client.GET('/production/work-sessions/{workSessionId}/workers', {
            params: { path: { workSessionId }, query: { active } },
            signal,
          }),
        );
      const workers = servedWorkers
        ? sessions.map((session) => [session.workSessionId, session.workers ?? []] as const)
        : await Promise.all(
            sessions.map(async (session) => {
              const [present, left] = await Promise.all([
                workersOf(session.workSessionId, true),
                workersOf(session.workSessionId, false),
              ]);
              return [session.workSessionId, [...present, ...left]] as const;
            }),
          );
      const views = toSessionViews(sessions, new Map(workers));
      const workerResults = toWorkerResults(
        results.items,
        views.flatMap((view) => view.participants),
      );

      const named = await Promise.all(
        workerResults.map(async (row) => {
          if (row.workerName !== null) return row;
          try {
            const { worker } = await runRequest(() =>
              client.GET('/mdm/workers/{workerId}', {
                params: { path: { workerId: row.workerId } },
                signal,
              }),
            );
            return { ...row, workerNo: worker.workerNo, workerName: worker.workerName };
          } catch {
            return row;
          }
        }),
      );

      return {
        sessions: views,
        workerResults: named,
        defectTypes: toDefectTypes(results.items),
        resultCount: results.items.length,
        sessionsTruncated: all.truncated || closed?.truncated === true,
        resultsTruncated: results.truncated,
      };
    },
  });
};
