import type { PickingOrder } from '../material-picking/picking';
import {
  demandLineOf,
  lineTextOf,
  requestDateOf,
  type DemandLine,
  type GoodsIssue,
} from './receipt';

export interface WaitingEntry {
  key: string;
  at: string;
  issue: GoodsIssue;
  partial: boolean;
}

export interface WaitingSource {
  line: DemandLine | null;
  requestedOn: string | null;
}

export interface WaitingGroup {
  key: string;
  source: WaitingSource;
  entries: WaitingEntry[];
}

export const waitingEntriesOf = (
  issues: readonly GoodsIssue[],
  partialIds: ReadonlySet<number>,
): WaitingEntry[] =>
  issues.map((issue) => ({
    key: `issue-${String(issue.goodsIssueId)}`,
    at: issue.issuedAt,
    issue,
    partial: partialIds.has(issue.goodsIssueId),
  }));

const timeOf = (at: string): number => Date.parse(at);

const sourceOf = ({ issue }: WaitingEntry): WaitingSource => ({
  line: demandLineOf(issue),
  requestedOn: requestDateOf(issue),
});

const keyOf = ({ line, requestedOn }: WaitingSource): string =>
  `request-${requestedOn ?? ''}-${line === null ? '' : lineTextOf(line)}`;

export const groupWaitingBySource = (entries: readonly WaitingEntry[]): WaitingGroup[] => {
  const groups = new Map<string, WaitingGroup>();
  const oldestFirst = [...entries].sort((a, b) => timeOf(a.at) - timeOf(b.at));

  for (const entry of oldestFirst) {
    const source = sourceOf(entry);
    const key = keyOf(source);
    const found = groups.get(key);

    if (found === undefined) {
      groups.set(key, { key, source, entries: [entry] });
    } else {
      found.entries.push(entry);
    }
  }

  return [...groups.values()];
};

export interface WaitingOrder {
  order: PickingOrder;
  entries: WaitingEntry[];
}

const orderIdOf = ({ issue }: WaitingEntry): number | null =>
  issue.sourceDocumentTypeCode === 'PICKING_ORDER' ? issue.sourceDocumentId : null;

export const splitByOrder = (
  entries: readonly WaitingEntry[],
  orders: readonly PickingOrder[],
): { requests: WaitingOrder[]; others: WaitingEntry[] } => {
  const listed = new Set(orders.map((order) => order.pickingOrderId));

  return {
    requests: orders.flatMap((order) => {
      const own = entries.filter((entry) => orderIdOf(entry) === order.pickingOrderId);

      return own.length === 0 ? [] : [{ order, entries: own }];
    }),
    others: entries.filter((entry) => !listed.has(orderIdOf(entry) ?? 0)),
  };
};
