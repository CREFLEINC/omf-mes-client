import { daysSince, toPlantParts } from '../../patterns/plant-time';
import type { UnfinishedTransfer } from '../stock-transfer/queries';
import type { GoodsIssue } from './receipt';

export type WaitingEntry = { key: string; at: string } & (
  | { kind: 'issue'; issue: GoodsIssue; partial: boolean }
  | { kind: 'transfer'; found: UnfinishedTransfer }
);

export interface WaitingGroup<Entry> {
  day: string | null;
  daysAgo: number;
  entries: Entry[];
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

export const groupWaitingByDay = <Entry extends { at: string }>(
  entries: readonly Entry[],
  today: string,
): WaitingGroup<Entry>[] => {
  const groups = new Map<string, WaitingGroup<Entry>>();
  const oldestFirst = [...entries].sort((a, b) => timeOf(a.at) - timeOf(b.at));

  for (const entry of oldestFirst) {
    const day = toPlantParts(entry.at)?.date ?? null;
    const found = groups.get(day ?? '');

    if (found === undefined) {
      groups.set(day ?? '', {
        day,
        daysAgo: day === null ? 0 : daysSince(day, today),
        entries: [entry],
      });
    } else {
      found.entries.push(entry);
    }
  }

  return [...groups.values()];
};
