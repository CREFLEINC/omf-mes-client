import { messages } from '@omf-mes/i18n';

import { ratioToPercentText, SHOWN_OPERATION_FLAG_KEYS } from './operation-order';
import type { RoutingOperation } from './types';

const t = messages.routing;

export type OperationCompareStatus = 'added' | 'removed' | 'changed' | 'same';

export interface OperationCompareRow {
  key: string;
  processId: number;
  base: RoutingOperation | null;
  target: RoutingOperation | null;
  status: OperationCompareStatus;
  changes: OperationFieldChange[];
}

export interface OperationFieldChange {
  label: string;
  before: string;
  after: string;
}

export const changeText = (change: OperationFieldChange): string =>
  `${change.label}: ${change.before} → ${change.after}`;

const FLAG_KEYS = SHOWN_OPERATION_FLAG_KEYS;

const show = (value: unknown): string =>
  value === null || value === undefined || value === '' ? t.values.empty : String(value);

const managedLabel = (operation: RoutingOperation): string => {
  const on = FLAG_KEYS.filter((key) => operation[key]).map((key) => t.operationFlags[key]);
  return on.length === 0 ? t.values.empty : on.join(', ');
};

export const compareOperations = (
  base: readonly RoutingOperation[],
  target: readonly RoutingOperation[],
): OperationCompareRow[] => {
  const keyed = (rows: readonly RoutingOperation[]) => {
    const seen = new Map<number, number>();
    return [...rows]
      .sort((left, right) => left.operationSeq - right.operationSeq)
      .map((row, index) => {
        const nth = (seen.get(row.processId) ?? 0) + 1;
        seen.set(row.processId, nth);
        return { key: `${String(row.processId)}#${String(nth)}`, row, position: index + 1 };
      });
  };
  const baseRows = keyed(base);
  const targetRows = keyed(target);
  const targetByKey = new Map(targetRows.map((entry) => [entry.key, entry]));
  const baseKeys = new Set(baseRows.map((entry) => entry.key));

  const diff = (
    before: { row: RoutingOperation; position: number },
    after: { row: RoutingOperation; position: number },
  ): OperationFieldChange[] => {
    const changes: OperationFieldChange[] = [];
    const push = (label: string, from: unknown, to: unknown) => {
      if (show(from) !== show(to)) changes.push({ label, before: show(from), after: show(to) });
    };
    push(t.fields.operationNo, before.position, after.position);
    push(t.fields.operationName, before.row.operationName, after.row.operationName);
    push(t.fields.managedItems, managedLabel(before.row), managedLabel(after.row));
    push(
      t.fields.standardCycleTimeSec,
      before.row.standardCycleTimeSec,
      after.row.standardCycleTimeSec,
    );
    const percent = (value: number | null | undefined): string | null =>
      value === null || value === undefined ? null : t.values.percent(ratioToPercentText(value));
    push(
      t.fields.standardYieldRate,
      percent(before.row.standardYieldRate),
      percent(after.row.standardYieldRate),
    );
    return changes;
  };

  const rows: OperationCompareRow[] = baseRows.map((entry) => {
    const match = targetByKey.get(entry.key);
    if (match === undefined) {
      return {
        key: entry.key,
        processId: entry.row.processId,
        base: entry.row,
        target: null,
        status: 'removed',
        changes: [],
      };
    }
    const changes = diff(entry, match);
    return {
      key: entry.key,
      processId: entry.row.processId,
      base: entry.row,
      target: match.row,
      status: changes.length === 0 ? 'same' : 'changed',
      changes,
    };
  });

  for (const entry of targetRows) {
    if (baseKeys.has(entry.key)) continue;
    rows.push({
      key: entry.key,
      processId: entry.row.processId,
      base: null,
      target: entry.row,
      status: 'added',
      changes: [],
    });
  }
  return rows;
};
