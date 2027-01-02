import type { paths, ReceiptLookupCandidate } from '@omf-mes/api-client';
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
import { readCart } from '../../patterns/picking-cart';
import { runRequest } from '../../patterns/request';
import type { PickingOrder } from '../material-picking/picking';
import { parseScannedCode } from './qr-payload';
import { remainingOf, type GoodsIssue, type GoodsIssueLine } from './receipt';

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

const targetOf = (request: ReceiptLookupCandidate['materialIssueRequest']) => {
  if (request === null) return NOT_TARGET;

  const replenishes = request.requestTypeCode === 'REPLENISHMENT';

  return {
    workOrderId: replenishes ? null : request.workOrderId,
    ...(replenishes || request.workOrderNo === null ? {} : { workOrderNo: request.workOrderNo }),
    destinationLocationId: request.destinationLocationId,
    kind: request.requestTypeCode,
    issueRequestNo: replenishes ? request.issueRequestNo : null,
  };
};

const foundOf = ({
  goodsIssue,
  lines,
  materialIssueRequest,
}: ReceiptLookupCandidate): ScannedIssue => ({
  issue: goodsIssue,
  lines,
  ...targetOf(materialIssueRequest),
});

const lookupIssue = async (
  client: Client,
  code: string,
  chosenIssueId: number | null,
  signal?: AbortSignal,
): Promise<IssueLookup> => {
  const scanned = parseScannedCode(code);
  let number = scanned.kind === 'cart' ? '' : scanned.goodsIssueNo;

  if (scanned.kind === 'cart') {
    const cart = await readCart(client, scanned.pickingCartId, signal);
    if (cart.goodsIssueNo === null) return { kind: 'cartNotIssued', cartNo: cart.cartNo };
    number = cart.goodsIssueNo;
  }

  const query = {
    ...('goodsIssueLineId' in scanned ? { goodsIssueLineId: scanned.goodsIssueLineId } : {}),
    ...(number === '' ? {} : { code: number }),
  };
  if (Object.keys(query).length === 0) return { kind: 'notFound' };

  const { lot, candidates } = await runRequest(() =>
    client.GET('/logistics/shopfloor-receipts:lookup', { params: { query }, signal }),
  );
  const [first] = candidates;

  if (lot === null) {
    return first === undefined
      ? { kind: 'notFound' }
      : { kind: 'issue', found: foundOf(first), scannedLotId: null };
  }
  if (first === undefined) return { kind: 'noneForLot', lotNo: lot.lotNo, lotId: lot.lotId };

  const chosen =
    chosenIssueId === null
      ? candidates.length === 1
        ? first
        : undefined
      : candidates.find(({ goodsIssue }) => goodsIssue.goodsIssueId === chosenIssueId);

  if (chosen !== undefined) {
    return { kind: 'issue', found: foundOf(chosen), scannedLotId: lot.lotId };
  }

  return {
    kind: 'pick',
    lotNo: lot.lotNo,
    candidates: candidates.map(({ goodsIssue, lines }) => {
      const mine = lines.filter((line) => line.lotId === lot.lotId);

      return {
        issue: goodsIssue,
        lineCount: lines.length,
        lotQty: mine.reduce((sum, line) => sum + remainingOf(line), 0),
        uomId: mine[0]?.uomId ?? null,
      };
    }),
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
