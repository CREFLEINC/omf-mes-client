import type { UnfinishedTransfer } from '../stock-transfer/queries';
import {
  demandLineOf,
  lineTextOf,
  requestDateOf,
  type DemandLine,
  type GoodsIssue,
} from './receipt';

export type WaitingEntry = { key: string; at: string } & (
  | { kind: 'issue'; issue: GoodsIssue; partial: boolean }
  | { kind: 'transfer'; found: UnfinishedTransfer }
);

export type WaitingSource =
  | { kind: 'request'; line: DemandLine | null; requestedOn: string | null }
  | { kind: 'transfer'; fromWarehouseId: number };

export interface WaitingGroup {
  key: string;
  source: WaitingSource;
  entries: WaitingEntry[];
}

export const waitingEntriesOf = (
  issues: readonly GoodsIssue[],
  partialIds: ReadonlySet<number>,
  transfers: readonly UnfinishedTransfer[],
): WaitingEntry[] => [
  ...issues.map((issue) => ({
    kind: 'issue' as const,
    key: `issue-${String(issue.goodsIssueId)}`,
    at: issue.issuedAt,
    issue,
    partial: partialIds.has(issue.goodsIssueId),
  })),
  ...transfers.map((found) => ({
    kind: 'transfer' as const,
    key: `transfer-${String(found.transfer.stockTransferId)}`,
    at: found.transfer.shippedAt ?? found.transfer.requestedAt,
    found,
  })),
];

const timeOf = (at: string): number => Date.parse(at);

const sourceOf = (entry: WaitingEntry): WaitingSource =>
  entry.kind === 'issue'
    ? {
        kind: 'request',
        line: demandLineOf(entry.issue),
        requestedOn: requestDateOf(entry.issue),
      }
    : { kind: 'transfer', fromWarehouseId: entry.found.transfer.fromWarehouseId };

const keyOf = (source: WaitingSource): string =>
  source.kind === 'request'
    ? `request-${source.requestedOn ?? ''}-${source.line === null ? '' : lineTextOf(source.line)}`
    : `transfer-${String(source.fromWarehouseId)}`;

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
