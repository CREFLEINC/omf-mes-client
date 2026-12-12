import type { AuditEventView } from './types';

export const PLACEHOLDER_TARGET_TYPE_CODES = [
  'APP_USER',
  'ROLE',
  'WORKER',
  'TERMINAL',
  'ITEM',
  'ROUTING',
  'INSPECTION_PLAN_VERSION',
] as const;
export const PLACEHOLDER_EVENT_TYPE_CODES: readonly string[] = [];

export const distinctValues = (
  rows: readonly AuditEventView[],
  pick: (row: AuditEventView) => string,
): string[] => {
  const values = new Set<string>();

  for (const row of rows) {
    const value = pick(row);
    if (value !== '') values.add(value);
  }

  return [...values].sort((left, right) => left.localeCompare(right));
};

export const withCurrentValue = (options: readonly string[], current: string): string[] =>
  current === '' || options.includes(current) ? [...options] : [current, ...options];

export const toCodeOptions = (
  placeholders: readonly string[],
  rows: readonly AuditEventView[],
  pick: (row: AuditEventView) => string,
  current: string,
): string[] => {
  const merged = [...new Set([...placeholders, ...distinctValues(rows, pick)])];

  return withCurrentValue(merged, current);
};
