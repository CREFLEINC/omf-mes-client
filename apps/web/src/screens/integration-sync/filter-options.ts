import type { IntegrationMessageRow } from './types';

export const PLACEHOLDER_STATUS_CODES: readonly string[] = [];
export const PLACEHOLDER_INTERFACE_CODES: readonly string[] = [];
export const PLACEHOLDER_DIRECTION_CODES = ['INBOUND', 'OUTBOUND'] as const;

export const distinctValues = (
  rows: readonly IntegrationMessageRow[],
  pick: (row: IntegrationMessageRow) => string,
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
  rows: readonly IntegrationMessageRow[],
  pick: (row: IntegrationMessageRow) => string,
  current: string,
): string[] => {
  const merged = [...new Set([...placeholders, ...distinctValues(rows, pick)])];

  return withCurrentValue(merged, current);
};
