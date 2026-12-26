import { getLotGoodsIssues, type ApiError, type components } from '@omf-mes/api-client';
import { useQueries } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import { DISPOSAL_FORM_ISSUE_TYPE_CODES } from './code-options';
import { issueKeys } from './queries';
import type { ReceiptLineView } from './types';

type GoodsIssueLine = components['schemas']['GoodsIssueLine'];

const SOURCE_DOCUMENT_TYPE_CODE = 'GOODS_RECEIPT';
const REGISTERED_STATUS_CODE = 'REGISTERED';
const REJECTED_APPROVAL_STATUS_CODE = 'REJECTED';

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

  const results = useQueries({
    queries: uniqueLotIds.map((lotId) => ({
      queryKey: [...issueKeys.all, 'requested', lotId] as const,
      staleTime: 0,
      queryFn: () =>
        runRequest(() =>
          getLotGoodsIssues(client, lotId, {
            sourceDocumentTypeCode: SOURCE_DOCUMENT_TYPE_CODE,
            statusCode: REGISTERED_STATUS_CODE,
          }),
        ),
    })),
  });

  const byLot = new Map<number, RequestedIssue>();
  const byIssue = new Map<number, RequestedIssue>();
  const linesOf = new Map<number, readonly GoodsIssueLine[]>();

  for (const [index, lotId] of uniqueLotIds.entries()) {
    for (const issue of results[index]?.data ?? []) {
      if (
        issue.sourceDocumentId !== goodsReceiptId ||
        issue.statusCode !== REGISTERED_STATUS_CODE ||
        !DISPOSAL_FORM_ISSUE_TYPE_CODES.includes(issue.issueTypeCode) ||
        issue.approvalStatusCode === REJECTED_APPROVAL_STATUS_CODE
      ) {
        continue;
      }

      const { goodsIssueId, goodsIssueNo, remarks, lines } = issue;
      const requested = { goodsIssueId, goodsIssueNo, remarks: remarks ?? '' };

      if (!byLot.has(lotId)) byLot.set(lotId, requested);
      byIssue.set(goodsIssueId, requested);
      linesOf.set(goodsIssueId, lines ?? []);
    }
  }

  const requestedLines = [...linesOf.values()].flat();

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
    issues: [...byIssue.values()],
    isPending: results.some((result) => result.isPending),
    isError: results.some((result) => result.isError),
    refetch: () => {
      for (const result of results) void result.refetch();
    },
  };
};
