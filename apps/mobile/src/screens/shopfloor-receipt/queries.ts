import { useQueries, useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { findLot } from '../../patterns/lots';
import { runRequest } from '../../patterns/request';
import { parseScannedCode } from './qr-payload';
import type { GoodsIssue, GoodsIssueLine } from './receipt';

type Client = ReturnType<typeof useApiClient>['client'];

export interface ScannedIssue {
  issue: GoodsIssue;
  lines: GoodsIssueLine[];
  workOrderId: number | null;
  workOrderNo?: string;
  destinationLocationId: number | null;
  kind: ReceiptKind | null;
  issueRequestNo: string | null;
}

export type ReceiptKind = 'WORK_ORDER' | 'REPLENISHMENT';

const NOT_TARGET = {
  workOrderId: null,
  destinationLocationId: null,
  kind: null,
  issueRequestNo: null,
};

const SEARCH_SIZE = 200;

const findByLineId = async (client: Client, goodsIssueLineId: number) => {
  const found = await runRequest(() =>
    client.GET('/logistics/goods-issues', {
      params: { query: { goodsIssueLineId, size: SEARCH_SIZE } },
    }),
  );

  return found.items[0];
};

const findByIssueNo = async (client: Client, goodsIssueNo: string) => {
  const found = await runRequest(() =>
    client.GET('/logistics/goods-issues', {
      params: { query: { q: goodsIssueNo, size: SEARCH_SIZE } },
    }),
  );

  return found.items.find((each) => each.goodsIssueNo === goodsIssueNo);
};

const linesOf = async (client: Client, goodsIssueId: number) =>
  (
    await runRequest(() =>
      client.GET('/logistics/goods-issues/{goodsIssueId}/lines', {
        params: { path: { goodsIssueId } },
      }),
    )
  ).items;

export interface IssueCandidate {
  issue: GoodsIssue;
  lineCount: number;
  lotQty: number;
  uomId: number | null;
}

export type IssueLookup =
  | { kind: 'issue'; found: ScannedIssue; scannedLotId: number | null }
  | { kind: 'noneForLot'; lotNo: string }
  | { kind: 'pick'; lotNo: string; candidates: IssueCandidate[] }
  | { kind: 'notFound' };

const findByLot = async (
  client: Client,
  lotId: number,
): Promise<{ issue: GoodsIssue; lines: GoodsIssueLine[] }[]> => {
  const found = await runRequest(() =>
    client.GET('/logistics/goods-issues', {
      params: { query: { lotId, awaitingShopfloorReceiptOnly: true, size: SEARCH_SIZE } },
    }),
  );
  const sorted = [...found.items].sort((a, b) => a.issuedAt.localeCompare(b.issuedAt));

  return Promise.all(
    sorted.map(async (issue) => ({ issue, lines: await linesOf(client, issue.goodsIssueId) })),
  );
};

const lookupIssue = async (
  client: Client,
  code: string,
  chosenIssueId: number | null,
): Promise<IssueLookup> => {
  const scanned = parseScannedCode(code);

  if (scanned.kind === 'issueNo' && scanned.goodsIssueNo !== '') {
    const lot = await findLot(client, scanned.goodsIssueNo);

    if (lot !== null) {
      const candidates = await findByLot(client, lot.lotId);
      const chosen =
        chosenIssueId === null
          ? candidates.length === 1
            ? candidates[0]
            : undefined
          : candidates.find((each) => each.issue.goodsIssueId === chosenIssueId);

      if (chosen !== undefined) {
        return {
          kind: 'issue',
          found: await openIssue(client, chosen.issue, chosen.lines),
          scannedLotId: lot.lotId,
        };
      }

      if (candidates.length === 0) return { kind: 'noneForLot', lotNo: lot.lotNo };

      return {
        kind: 'pick',
        lotNo: lot.lotNo,
        candidates: candidates.map(({ issue, lines }) => {
          const mine = lines.filter((line) => line.lotId === lot.lotId);

          return {
            issue,
            lineCount: lines.length,
            lotQty: mine.reduce((sum, line) => sum + line.issueQty, 0),
            uomId: mine[0]?.uomId ?? null,
          };
        }),
      };
    }
  }

  const issue =
    scanned.kind === 'issueLine'
      ? ((await findByLineId(client, scanned.goodsIssueLineId)) ??
        (scanned.goodsIssueNo === ''
          ? undefined
          : await findByIssueNo(client, scanned.goodsIssueNo)))
      : scanned.goodsIssueNo === ''
        ? undefined
        : await findByIssueNo(client, scanned.goodsIssueNo);

  if (issue === undefined) {
    return { kind: 'notFound' };
  }

  return {
    kind: 'issue',
    found: await openIssue(client, issue, await linesOf(client, issue.goodsIssueId)),
    scannedLotId: null,
  };
};

const openIssue = async (
  client: Client,
  issue: GoodsIssue,
  lineItems: GoodsIssueLine[],
): Promise<ScannedIssue> => {
  if (issue.sourceDocumentTypeCode !== 'PICKING_ORDER') {
    return { issue, lines: lineItems, ...NOT_TARGET };
  }

  const picking = await runRequest(() =>
    client.GET('/logistics/picking-orders/{pickingOrderId}', {
      params: { path: { pickingOrderId: issue.sourceDocumentId } },
    }),
  );

  if (picking.pickingOrder.sourceDocumentTypeCode !== 'MATERIAL_ISSUE_REQUEST') {
    return { issue, lines: lineItems, ...NOT_TARGET };
  }

  const request = await runRequest(() =>
    client.GET('/logistics/material-issue-requests/{materialIssueRequestId}', {
      params: { path: { materialIssueRequestId: picking.pickingOrder.sourceDocumentId } },
    }),
  );

  const found = request.materialIssueRequest;

  if (found.requestTypeCode === 'REPLENISHMENT') {
    return {
      issue,
      lines: lineItems,
      workOrderId: null,
      destinationLocationId: found.destinationLocationId,
      kind: 'REPLENISHMENT',
      issueRequestNo: found.issueRequestNo,
    };
  }

  return {
    issue,
    lines: lineItems,
    workOrderId: found.workOrderId,
    ...(found.workOrderNo == null ? {} : { workOrderNo: found.workOrderNo }),
    destinationLocationId: found.destinationLocationId,
    kind: 'WORK_ORDER',
    issueRequestNo: null,
  };
};

export const useScannedGoodsIssue = (
  code: string | null,
  chosenIssueId: number | null = null,
): UseQueryResult<IssueLookup> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['shopfloor-receipt-issue', code, chosenIssueId] as const,
    enabled: code !== null,
    queryFn: () => {
      if (code === null) {
        throw new Error('스캔하기 전에는 출고 전표를 조회하지 않습니다.');
      }

      return lookupIssue(client, code, chosenIssueId);
    },
  });
};

export const WAITING_SIZE = 200;

export const waitingIssueKeys = {
  all: ['shopfloor-receipt-waiting'] as const,
  list: (warehouseId: number) => ['shopfloor-receipt-waiting', warehouseId] as const,
};

const isWorkOrderDirect = (issue: GoodsIssue): boolean =>
  issue.destinationTypeCode === null || issue.destinationTypeCode === undefined;

export const useWaitingIssues = (warehouseId: number | null): UseQueryResult<GoodsIssue[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: waitingIssueKeys.list(warehouseId ?? 0),
    enabled: warehouseId !== null,
    staleTime: 0,
    refetchOnMount: 'always',
    queryFn: async () => {
      if (warehouseId === null) {
        throw new Error('단말 창고를 알기 전에는 받을 출고를 조회하지 않습니다.');
      }

      const awaiting = (extra: { destinationWarehouseId?: number }) =>
        runRequest(() =>
          client.GET('/logistics/goods-issues', {
            params: {
              query: {
                awaitingShopfloorReceiptOnly: true,
                sort: 'issuedAt,desc',
                size: WAITING_SIZE,
                ...extra,
              },
            },
          }),
        );
      const [mine, all] = await Promise.all([
        awaiting({ destinationWarehouseId: warehouseId }),
        awaiting({}),
      ]);
      const seen = new Set(mine.items.map((issue) => issue.goodsIssueId));
      const direct = all.items.filter(
        (issue) => isWorkOrderDirect(issue) && !seen.has(issue.goodsIssueId),
      );

      return [...mine.items, ...direct].sort((a, b) => b.issuedAt.localeCompare(a.issuedAt));
    },
  });
};

export type ReceivedCheck = 'received' | 'clear' | 'unknown' | 'checking';

export const useAlreadyReceived = (goodsIssueId: number | null): ReceivedCheck => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: ['shopfloor-receipt-existing', goodsIssueId] as const,
    enabled: goodsIssueId !== null,
    staleTime: 0,
    gcTime: 0,
    queryFn: async () => {
      if (goodsIssueId === null) {
        throw new Error('출고 전표를 찾기 전에는 수령 여부를 묻지 않습니다.');
      }

      const found = await runRequest(() =>
        client.GET('/logistics/shopfloor-receipts', {
          params: { query: { goodsIssueId, size: 1 } },
        }),
      );

      return found.items.length > 0;
    },
  });

  if (goodsIssueId === null) {
    return 'clear';
  }

  if (query.isPending) {
    return 'checking';
  }

  return query.data === undefined ? 'unknown' : query.data ? 'received' : 'clear';
};
