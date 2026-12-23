import type { ApiError } from '@omf-mes/api-client';
import { useQueries } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import { DISPOSAL_FORM_ISSUE_TYPE_CODES } from './code-options';
import { approvalKeys, fetchGoodsIssueDetail, issueKeys } from './queries';
import type { ReceiptLineView } from './types';

const SOURCE_DOCUMENT_TYPE_CODE = 'GOODS_RECEIPT';
const REGISTERED_STATUS_CODE = 'REGISTERED';
const REJECTED_APPROVAL_STATUS_CODE = 'REJECTED';
const ISSUE_PAGE_SIZE = 200;

export const isAlreadyRequested = (error: ApiError | null): boolean =>
  error?.kind === 'conflict' && error.code === 'DISPOSAL_ALREADY_REQUESTED';

export interface RequestedIssue {
  goodsIssueId: number;
  goodsIssueNo: string;
  remarks: string;
}

export interface LineRequest {
  goodsIssueNo: string;
  qty: number | null;
}

export interface RequestedLots {
  requestOf: (line: ReceiptLineView) => LineRequest | null;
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
        issue.sourceDocumentId === goodsReceiptId &&
        issue.statusCode === REGISTERED_STATUS_CODE &&
        DISPOSAL_FORM_ISSUE_TYPE_CODES.includes(issue.issueTypeCode),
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

  const issues = [...byIssue.values()];

  const detailResults = useQueries({
    queries: issues.map(({ goodsIssueId }) => ({
      queryKey: issueKeys.detail(goodsIssueId),
      queryFn: () => fetchGoodsIssueDetail(client, goodsIssueId),
    })),
  });

  const requestedLines = detailResults.flatMap((result) => result.data?.lines ?? []);

  const results = [...issueResults, ...approvalResults];

  return {
    requestOf: (line) => {
      const issue = byLot.get(line.lotId);

      if (issue === undefined) return null;

      const matched = requestedLines.filter(
        (requested) =>
          requested.lotId === line.lotId &&
          requested.sourceLocationId === line.destinationLocationId,
      );

      return {
        goodsIssueNo: issue.goodsIssueNo,
        qty: matched.length === 0 ? null : matched.reduce((sum, { issueQty }) => sum + issueQty, 0),
      };
    },
    issues,
    isPending: results.some((result) => result.isPending),
    isError: results.some((result) => result.isError),
    refetch: () => {
      for (const result of [...results, ...detailResults]) void result.refetch();
    },
  };
};
