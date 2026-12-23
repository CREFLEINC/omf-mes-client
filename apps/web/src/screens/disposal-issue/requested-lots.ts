import { useQueries } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import { approvalKeys, issueKeys } from './queries';

const SOURCE_DOCUMENT_TYPE_CODE = 'GOODS_RECEIPT';
const REGISTERED_STATUS_CODE = 'REGISTERED';
const REJECTED_APPROVAL_STATUS_CODE = 'REJECTED';
const ISSUE_PAGE_SIZE = 200;

export interface RequestedIssue {
  goodsIssueId: number;
  goodsIssueNo: string;
  remarks: string;
}

export interface RequestedLots {
  issueOf: (lotId: number) => RequestedIssue | null;
  issues: RequestedIssue[];
  isPending: boolean;
  isError: boolean;
  refetch: () => void;
}

export const useRequestedLots = (
  goodsReceiptId: number | null,
  lotIds: readonly number[],
): RequestedLots => {
  const { client } = useApiClient();
  const uniqueLotIds = goodsReceiptId === null ? [] : [...new Set(lotIds)];

  const issueResults = useQueries({
    queries: uniqueLotIds.map((lotId) => ({
      queryKey: [...issueKeys.all, 'requested', lotId] as const,
      staleTime: 0,
      queryFn: () =>
        runRequest(() =>
          client.GET('/logistics/goods-issues', {
            params: {
              query: {
                sourceDocumentTypeCode: SOURCE_DOCUMENT_TYPE_CODE,
                statusCode: REGISTERED_STATUS_CODE,
                lotId,
                size: ISSUE_PAGE_SIZE,
              },
            },
          }),
        ),
    })),
  });

  const registeredOf = uniqueLotIds.map((lotId, index) => ({
    lotId,
    issues: (issueResults[index]?.data?.items ?? []).filter(
      (issue) =>
        issue.sourceDocumentId === goodsReceiptId && issue.statusCode === REGISTERED_STATUS_CODE,
    ),
  }));

  const approvalIds = [
    ...new Set(
      registeredOf.flatMap(({ issues }) =>
        issues.flatMap((issue) => issue.approvalRequestId ?? []),
      ),
    ),
  ];

  const approvalResults = useQueries({
    queries: approvalIds.map((approvalRequestId) => ({
      queryKey: approvalKeys.detail(approvalRequestId),
      staleTime: 0,
      queryFn: () =>
        runRequest(() =>
          client.GET('/app/approval-requests/{approvalRequestId}', {
            params: { path: { approvalRequestId } },
          }),
        ),
    })),
  });

  const rejectedIds = new Set(
    approvalIds.filter(
      (_, index) =>
        approvalResults[index]?.data?.request.statusCode === REJECTED_APPROVAL_STATUS_CODE,
    ),
  );

  const byLot = new Map<number, RequestedIssue>();
  const byIssue = new Map<number, RequestedIssue>();

  for (const { lotId, issues } of registeredOf) {
    for (const { goodsIssueId, goodsIssueNo, approvalRequestId, remarks } of issues) {
      if (approvalRequestId != null && rejectedIds.has(approvalRequestId)) continue;

      const requested = { goodsIssueId, goodsIssueNo, remarks: remarks ?? '' };

      if (!byLot.has(lotId)) byLot.set(lotId, requested);
      byIssue.set(goodsIssueId, requested);
    }
  }

  const results = [...issueResults, ...approvalResults];

  return {
    issueOf: (lotId) => byLot.get(lotId) ?? null,
    issues: [...byIssue.values()],
    isPending: results.some((result) => result.isPending),
    isError: results.some((result) => result.isError),
    refetch: () => {
      for (const result of results) void result.refetch();
    },
  };
};
