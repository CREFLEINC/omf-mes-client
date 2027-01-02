import type { paths } from '@omf-mes/api-client';
import {
  keepPreviousData,
  queryOptions,
  skipToken,
  useQueries,
  useQuery,
  useQueryClient,
  type UseQueryResult,
} from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { findLot } from '../../patterns/lots';
import { readCart } from '../../patterns/picking-cart';
import { runRequest } from '../../patterns/request';
import type { PickingOrder } from '../material-picking/picking';
import { parseScannedCode } from './qr-payload';
import {
  isPartlyReceived,
  receivableLinesOf,
  remainingOf,
  type GoodsIssue,
  type GoodsIssueLine,
} from './receipt';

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

const findByLineId = async (client: Client, goodsIssueLineId: number, signal?: AbortSignal) => {
  const found = await runRequest(() =>
    client.GET('/logistics/goods-issues', {
      params: { query: { goodsIssueLineId, size: SEARCH_SIZE } },
      signal,
    }),
  );

  return found.items[0];
};

const findByIssueNo = async (client: Client, goodsIssueNo: string, signal?: AbortSignal) => {
  const found = await runRequest(() =>
    client.GET('/logistics/goods-issues', {
      params: { query: { q: goodsIssueNo, size: SEARCH_SIZE } },
      signal,
    }),
  );

  return found.items.find((each) => each.goodsIssueNo === goodsIssueNo);
};

const linesOf = async (client: Client, goodsIssueId: number, signal?: AbortSignal) =>
  (
    await runRequest(() =>
      client.GET('/logistics/goods-issues/{goodsIssueId}/lines', {
        params: { path: { goodsIssueId } },
        signal,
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
  | { kind: 'noneForLot'; lotNo: string; lotId: number }
  | { kind: 'pick'; lotNo: string; candidates: IssueCandidate[] }
  | { kind: 'cartNotIssued'; cartNo: number }
  | { kind: 'notFound' };

const findByLot = async (
  client: Client,
  lotId: number,
  signal?: AbortSignal,
): Promise<{ issue: GoodsIssue; lines: GoodsIssueLine[] }[]> => {
  const [waiting, partial] = await Promise.all([
    runRequest(() =>
      client.GET('/logistics/goods-issues', {
        params: { query: { lotId, awaitingShopfloorReceiptOnly: true, size: SEARCH_SIZE } },
        signal,
      }),
    ),
    runRequest(() =>
      client.GET('/logistics/goods-issues', {
        params: { query: { lotId, partiallyReceivedOnly: true, size: SEARCH_SIZE } },
        signal,
      }),
    ),
  ]);
  const waitingIds = new Set(waiting.items.map((issue) => issue.goodsIssueId));
  const opened = await Promise.all(
    mergeIssues(waiting.items, partial.items).map(async (issue) => ({
      issue,
      lines: await linesOf(client, issue.goodsIssueId, signal),
    })),
  );

  return opened.filter(
    ({ issue, lines }) =>
      waitingIds.has(issue.goodsIssueId) ||
      (isPartlyReceived(lines) && receivableLinesOf(lines).length > 0),
  );
};

const lookupIssue = async (
  client: Client,
  code: string,
  chosenIssueId: number | null,
  signal?: AbortSignal,
): Promise<IssueLookup> => {
  const scanned = parseScannedCode(code);
  let cartIssueNo: string | null = null;

  if (scanned.kind === 'cart') {
    const cart = await readCart(client, scanned.pickingCartId, signal);
    if (cart.goodsIssueNo === null) return { kind: 'cartNotIssued', cartNo: cart.cartNo };
    cartIssueNo = cart.goodsIssueNo;
  }

  if (scanned.kind === 'issueNo' && scanned.goodsIssueNo !== '') {
    const lot = await findLot(client, scanned.goodsIssueNo);

    if (lot !== null) {
      const candidates = await findByLot(client, lot.lotId, signal);
      const chosen =
        chosenIssueId === null
          ? candidates.length === 1
            ? candidates[0]
            : undefined
          : candidates.find((each) => each.issue.goodsIssueId === chosenIssueId);

      if (chosen !== undefined) {
        return {
          kind: 'issue',
          found: await openIssue(client, chosen.issue, chosen.lines, signal),
          scannedLotId: lot.lotId,
        };
      }

      if (candidates.length === 0) {
        return { kind: 'noneForLot', lotNo: lot.lotNo, lotId: lot.lotId };
      }

      return {
        kind: 'pick',
        lotNo: lot.lotNo,
        candidates: candidates.map(({ issue, lines }) => {
          const mine = lines.filter((line) => line.lotId === lot.lotId);

          return {
            issue,
            lineCount: lines.length,
            lotQty: mine.reduce((sum, line) => sum + remainingOf(line), 0),
            uomId: mine[0]?.uomId ?? null,
          };
        }),
      };
    }
  }

  const issueNo = cartIssueNo ?? (scanned.kind === 'issueNo' ? scanned.goodsIssueNo : '');
  const issue =
    scanned.kind === 'issueLine' || scanned.kind === 'issueBundle'
      ? ((await findByLineId(client, scanned.goodsIssueLineId, signal)) ??
        (scanned.goodsIssueNo === ''
          ? undefined
          : await findByIssueNo(client, scanned.goodsIssueNo, signal)))
      : issueNo === ''
        ? undefined
        : await findByIssueNo(client, issueNo, signal);

  if (issue === undefined) {
    return { kind: 'notFound' };
  }

  return {
    kind: 'issue',
    found: await openIssue(
      client,
      issue,
      await linesOf(client, issue.goodsIssueId, signal),
      signal,
    ),
    scannedLotId: null,
  };
};

const openIssue = async (
  client: Client,
  issue: GoodsIssue,
  lineItems: GoodsIssueLine[],
  signal?: AbortSignal,
): Promise<ScannedIssue> => {
  if (issue.sourceDocumentTypeCode !== 'PICKING_ORDER') {
    return { issue, lines: lineItems, ...NOT_TARGET };
  }

  const picking = await runRequest(() =>
    client.GET('/logistics/picking-orders/{pickingOrderId}', {
      params: { path: { pickingOrderId: issue.sourceDocumentId } },
      signal,
    }),
  );

  if (picking.pickingOrder.sourceDocumentTypeCode !== 'MATERIAL_ISSUE_REQUEST') {
    return { issue, lines: lineItems, ...NOT_TARGET };
  }

  const request = await runRequest(() =>
    client.GET('/logistics/material-issue-requests/{materialIssueRequestId}', {
      params: { path: { materialIssueRequestId: picking.pickingOrder.sourceDocumentId } },
      signal,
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

export const useReadIssueLines = () => {
  const { client } = useApiClient();

  return (goodsIssueId: number): Promise<GoodsIssueLine[]> => linesOf(client, goodsIssueId);
};

export const scannedIssueKey = ['shopfloor-receipt-issue'] as const;

const scannedIssueQuery = (client: Client, code: string | null, chosenIssueId: number | null) =>
  queryOptions({
    queryKey: [...scannedIssueKey, code, chosenIssueId] as const,
    queryFn: ({ signal }) => {
      if (code === null) {
        throw new Error('스캔하기 전에는 출고 전표를 조회하지 않습니다.');
      }

      return lookupIssue(client, code, chosenIssueId, signal);
    },
  });

export const useScannedGoodsIssue = (
  code: string | null,
  chosenIssueId: number | null = null,
): UseQueryResult<IssueLookup> => {
  const { client } = useApiClient();

  return useQuery({ ...scannedIssueQuery(client, code, chosenIssueId), enabled: code !== null });
};

export const useFindScannedIssue = () => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();

  return (code: string): Promise<IssueLookup> =>
    queryClient.fetchQuery({ ...scannedIssueQuery(client, code, null), staleTime: 0 });
};

export const WAITING_SIZE = 200;
const LINES_REFRESH_MS = 60_000;

type WaitingState = 'awaitingShopfloorReceiptOnly' | 'partiallyReceivedOnly';
type WaitingIssueQuery = NonNullable<
  paths['/logistics/goods-issues']['get']['parameters']['query']
> & { withLines?: boolean };

const waitingIssueQuery = (scope: number | 'plant', state: WaitingState): WaitingIssueQuery => ({
  [state]: true,
  ...(scope === 'plant' ? {} : { destinationWarehouseId: scope }),
  sort: 'issuedAt,asc',
  size: WAITING_SIZE,
});

const mergeIssues = (
  waiting: readonly GoodsIssue[],
  partial: readonly GoodsIssue[],
): GoodsIssue[] => {
  const waitingIds = new Set(waiting.map((issue) => issue.goodsIssueId));

  return [...waiting, ...partial.filter((issue) => !waitingIds.has(issue.goodsIssueId))].sort(
    (a, b) => a.issuedAt.localeCompare(b.issuedAt) || a.goodsIssueId - b.goodsIssueId,
  );
};

export interface WaitingIssues {
  issues: GoodsIssue[];
  partialIds: ReadonlySet<number>;
}

export const waitingIssueKeys = {
  all: ['shopfloor-receipt-waiting'] as const,
  list: (scope: number | 'plant') => ['shopfloor-receipt-waiting', scope] as const,
  orders: (scope: number | 'plant') => ['shopfloor-receipt-waiting', scope, 'orders'] as const,
  itemIds: (scope: number | 'plant', goodsIssueIds: readonly number[]) =>
    ['shopfloor-receipt-waiting', scope, 'item-ids', ...goodsIssueIds] as const,
  lines: (goodsIssueId: number) => ['shopfloor-receipt-waiting', 'lines', goodsIssueId] as const,
};

export const useIssueLines = (
  goodsIssueIds: readonly number[],
): ReadonlyMap<number, GoodsIssueLine[]> => {
  const { client } = useApiClient();

  return useQueries({
    queries: goodsIssueIds.map((goodsIssueId) => ({
      queryKey: waitingIssueKeys.lines(goodsIssueId),
      staleTime: 0,
      refetchInterval: LINES_REFRESH_MS,
      queryFn: ({ signal }: { signal: AbortSignal }) => linesOf(client, goodsIssueId, signal),
    })),
    combine: (results) =>
      new Map(
        results.flatMap((result, index) => {
          const goodsIssueId = goodsIssueIds[index];

          return result.data === undefined || goodsIssueId === undefined
            ? []
            : [[goodsIssueId, result.data] as const];
        }),
      ),
  });
};

/** `scope` — 단말 창고, 또는 `'plant'`(창고 미지정 단말: 서버가 단말 공장으로 거른다 · #2600). */
export const useWaitingIssues = (scope: number | 'plant' | null): UseQueryResult<WaitingIssues> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: waitingIssueKeys.list(scope ?? 0),
    enabled: scope !== null,
    staleTime: 0,
    refetchOnMount: 'always',
    queryFn: async ({ signal }) => {
      if (scope === null) {
        throw new Error('단말 창고를 알기 전에는 받을 출고를 조회하지 않습니다.');
      }

      const listOf = (state: WaitingState) =>
        runRequest(() =>
          client.GET('/logistics/goods-issues', {
            params: { query: waitingIssueQuery(scope, state) },
            signal,
          }),
        );
      const [waiting, counts] = await Promise.all([
        listOf('awaitingShopfloorReceiptOnly'),
        runRequest(() => client.GET('/app/terminal-work-counts', { signal })).catch(
          () => undefined,
        ),
      ]);
      const partial =
        (counts?.shopfloorReceiptPartial ?? 0) > 0
          ? (await listOf('partiallyReceivedOnly')).items
          : [];
      const waitingIds = new Set(waiting.items.map((issue) => issue.goodsIssueId));

      return {
        issues: mergeIssues(waiting.items, partial),
        partialIds: new Set(
          partial
            .map((issue) => issue.goodsIssueId)
            .filter((goodsIssueId) => !waitingIds.has(goodsIssueId)),
        ),
      };
    },
  });
};

export const useWaitingOrders = (scope: number | 'plant'): UseQueryResult<PickingOrder[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: waitingIssueKeys.orders(scope),
    staleTime: 0,
    refetchOnMount: 'always',
    queryFn: async ({ signal }) => {
      const query = {
        shopfloorReceiptWaiting: true,
        ...(scope === 'plant' ? {} : { toWarehouseId: scope }),
        size: WAITING_SIZE,
      };
      const { items } = await runRequest(() =>
        client.GET('/logistics/picking-orders', { params: { query }, signal }),
      );

      return items;
    },
  });
};

export const useWaitingItemIds = (
  scope: number | 'plant',
  goodsIssueIds: readonly number[],
  enabled: boolean,
): UseQueryResult<ReadonlyMap<number, number[]>> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: waitingIssueKeys.itemIds(scope, goodsIssueIds),
    enabled: enabled && goodsIssueIds.length > 0,
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }) => {
      const query: WaitingIssueQuery = {
        ...waitingIssueQuery(scope, 'awaitingShopfloorReceiptOnly'),
        withLines: true,
      };
      const { items } = await runRequest(() =>
        client.GET('/logistics/goods-issues', { params: { query }, signal }),
      );

      return new Map(
        items.map((issue) => [
          issue.goodsIssueId,
          [...new Set((issue.lines ?? []).map((line) => line.itemId))],
        ]),
      );
    },
  });
};

export const useListedIssueIds = (scope: number | 'plant' | null): ReadonlySet<number> => {
  const listed = useQuery<WaitingIssues>({
    queryKey: waitingIssueKeys.list(scope ?? 0),
    queryFn: skipToken,
  });

  return new Set((listed.data?.issues ?? []).map((issue) => issue.goodsIssueId));
};

export type ReceivedCheck = 'received' | 'clear' | 'unknown' | 'checking';

export const useAlreadyReceived = (goodsIssueId: number | null): ReceivedCheck => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: ['shopfloor-receipt-existing', goodsIssueId] as const,
    enabled: goodsIssueId !== null,
    staleTime: 0,
    gcTime: 0,
    queryFn: async ({ signal }) => {
      if (goodsIssueId === null) {
        throw new Error('출고 전표를 찾기 전에는 수령 여부를 묻지 않습니다.');
      }

      const found = await runRequest(() =>
        client.GET('/logistics/shopfloor-receipts', {
          params: { query: { goodsIssueId, size: 1 } },
          signal,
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
