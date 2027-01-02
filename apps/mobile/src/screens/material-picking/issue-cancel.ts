import {
  demandLines,
  type ApiError,
  type components,
  type GoodsIssueListed,
} from '@omf-mes/api-client';
import { masterName, messages } from '@omf-mes/i18n';

export type GoodsIssue = GoodsIssueListed;
export type GoodsIssueLine = components['schemas']['GoodsIssueLine'];

type PickingLine = components['schemas']['PickingLine'];
export type LoadedCart = components['schemas']['PickedLotCart'];

export const REASON_MAX = 500;

export const ISSUE_STATUS = {
  registered: 'REGISTERED',
  posted: 'POSTED',
  cancelRequested: 'CANCEL_REQUESTED',
  cancelled: 'CANCELLED',
} as const;

export type CancelLock = 'cancelled' | 'cancelRequested' | 'received';

export const cancelLockOf = (
  issue: GoodsIssue,
  cancellable: readonly GoodsIssue[] | undefined,
): CancelLock | null => {
  if (issue.statusCode === ISSUE_STATUS.cancelled) return 'cancelled';
  if (issue.statusCode === ISSUE_STATUS.cancelRequested) return 'cancelRequested';

  return cancellable === undefined ||
    cancellable.some((each) => each.goodsIssueId === issue.goodsIssueId)
    ? null
    : 'received';
};

export interface IssuedItem {
  key: string;
  itemId: number;
  uomId: number;
  lotCount: number;
  qty: number;
}

export const issuedItemsOf = (lines: readonly GoodsIssueLine[]): IssuedItem[] => {
  const groups = new Map<
    string,
    { itemId: number; uomId: number; lots: Set<number>; qty: number }
  >();

  for (const line of lines) {
    const key = `${String(line.itemId)}:${String(line.uomId)}`;
    const group = groups.get(key) ?? {
      itemId: line.itemId,
      uomId: line.uomId,
      lots: new Set<number>(),
      qty: 0,
    };

    group.lots.add(line.lotId);
    group.qty += line.issueQty;
    groups.set(key, group);
  }

  return [...groups].map(([key, { lots, ...group }]) => ({ key, ...group, lotCount: lots.size }));
};

export interface IssuedItemRow {
  key: string;
  issue: GoodsIssue;
  item: IssuedItem;
  itemCode: string;
}

export const issuedItemRowsOf = (
  issues: readonly GoodsIssue[],
  items: ReadonlyMap<number, { itemCode: string; itemName: string }>,
  term: string,
): IssuedItemRow[] => {
  const needle = term.trim().toLowerCase();

  return issues.flatMap((issue) =>
    issuedItemsOf(issue.lines ?? []).flatMap((item) => {
      const found = items.get(item.itemId);

      return found !== undefined &&
        [found.itemCode, found.itemName].some((text) => text.toLowerCase().includes(needle))
        ? [
            {
              key: `${String(issue.goodsIssueId)}:${item.key}`,
              issue,
              item,
              itemCode: found.itemCode,
            },
          ]
        : [];
    }),
  );
};

export interface LineFilter {
  key: string;
  name: string;
}

const NO_LINE_KEY = 'none';

export type LinkedIssue = Pick<GoodsIssue, 'demandWorkOrders' | 'statusCode'>;

const lineFiltersOf = (issue: LinkedIssue | undefined): LineFilter[] => {
  if (issue === undefined) return [];

  const lines = demandLines(issue.demandWorkOrders);

  // 취소한 출고는 서버가 생산라인 연결을 지워 미지정과 구분되지 않는다
  if (lines.length === 0 && issue.statusCode !== ISSUE_STATUS.cancelled) {
    return [{ key: NO_LINE_KEY, name: messages.shopfloorReceipt.waiting.noLine }];
  }

  return lines.map((line) => ({
    key: String(line.productionLineId),
    name: masterName(line, line.lineName),
  }));
};

export const rowsOfLine = <Row extends { issue: LinkedIssue | undefined }>(
  rows: readonly Row[],
  lineKey: string,
): Row[] => rows.filter(({ issue }) => lineFiltersOf(issue).some(({ key }) => key === lineKey));

export type LineChoice = LineFilter & { count: number };

export const lineChoicesOf = (
  rows: readonly { issue: LinkedIssue | undefined }[],
): LineChoice[] => {
  const choices = new Map<string, LineChoice>();

  for (const { issue } of rows) {
    for (const line of lineFiltersOf(issue)) {
      choices.set(line.key, { ...line, count: (choices.get(line.key)?.count ?? 0) + 1 });
    }
  }

  return [...choices.values()].sort(
    (a, b) =>
      Number(a.key === NO_LINE_KEY) - Number(b.key === NO_LINE_KEY) ||
      a.name.localeCompare(b.name, undefined, { numeric: true }),
  );
};

export const workOrderNosOf = (issue: GoodsIssue): string[] => {
  const demanded = (issue.demandWorkOrders ?? []).map((each) => each.workOrderNo);

  return demanded.length > 0 || issue.workOrderNo === null ? demanded : [issue.workOrderNo];
};

export const cartOfIssue = (
  issued: readonly GoodsIssueLine[],
  picked: readonly PickingLine[],
): LoadedCart | null =>
  picked.flatMap((line) => line.pickedLots ?? []).find((each) => each.lotId === issued[0]?.lotId)
    ?.cart ?? null;

export type CancelFailure =
  { kind: 'unknown' } | { kind: 'refused'; message: string | null; settled: boolean };

const SERVER_FAULT = 500;

export const cancelFailureOf = (error: ApiError): CancelFailure => {
  if (error.kind === 'network' || (error.status ?? 0) >= SERVER_FAULT) {
    return { kind: 'unknown' };
  }

  const [first] =
    error.kind === 'validation' || error.kind === 'stateLocked' ? error.errors : [undefined];
  const message = (first?.message ?? ('message' in error ? error.message : undefined))?.trim();

  return {
    kind: 'refused',
    message: message === undefined || message === '' ? null : message,
    settled: first?.code === 'ALREADY_CANCELLED',
  };
};
