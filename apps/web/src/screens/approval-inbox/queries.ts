import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import type { RequestListQuery } from './filters';
import type { ApprovalRequest, ApprovalRequestDetail, PageMeta } from './types';

export interface RequestListResponse {
  items: ApprovalRequest[];
  page: PageMeta;
}

export const inboxKeys = {
  all: ['approval-requests'] as const,
  list: (query: RequestListQuery) => ['approval-requests', 'list', query] as const,
  pendingCount: () => ['approval-requests', 'pending-count'] as const,
  detail: (approvalRequestId: number) =>
    ['approval-requests', 'detail', approvalRequestId] as const,
};

export const requestDetailPath = (approvalRequestId: number): string =>
  `/app/approval-requests/${String(approvalRequestId)}`;

export const PENDING_COUNT_SIZE = 1;

const NO_SELECTION_PATH_ID = 0;

export const useRequestList = (query: RequestListQuery): UseQueryResult<RequestListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: inboxKeys.list(query),
    queryFn: ({ signal }) =>
      runRequest(() => client.GET('/app/approval-requests', { params: { query }, signal })),
  });
};

export const usePendingCount = (): UseQueryResult<RequestListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: inboxKeys.pendingCount(),
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/app/approval-requests', {
          params: { query: { myTurnOnly: true, size: PENDING_COUNT_SIZE } },
          signal,
        }),
      ),
  });
};

export const useRequestDetail = (
  approvalRequestId: number | null,
): UseQueryResult<ApprovalRequestDetail> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: inboxKeys.detail(approvalRequestId ?? 0),
    enabled: approvalRequestId !== null,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/app/approval-requests/{approvalRequestId}', {
          params: { path: { approvalRequestId: approvalRequestId ?? NO_SELECTION_PATH_ID } },
          signal,
        }),
      ),
  });
};
