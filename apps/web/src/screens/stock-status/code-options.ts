import type { BalanceView } from './types';

export const PLACEHOLDER_QUALITY_STATUS_CODES: readonly string[] = [];
export const PLACEHOLDER_INVENTORY_STATUS_CODES = [
  'AVAILABLE',
  'BLOCKED',
  'IN_TRANSIT',
  'ON_HOLD',
] as const;
export const PLACEHOLDER_OWNERSHIP_TYPE_CODES: readonly string[] = [];

export type CodePicker = (row: BalanceView) => string | null;

export const distinctCodes = (rows: readonly BalanceView[], pick: CodePicker): string[] => {
  const values = new Set<string>();

  for (const row of rows) {
    const code = pick(row);

    if (code !== null && code !== '') values.add(code);
  }

  return [...values].sort((left, right) => left.localeCompare(right));
};

export const withCurrentValue = (options: readonly string[], current: string): string[] =>
  current === '' || options.includes(current) ? [...options] : [current, ...options];

export const toCodeOptions = (
  placeholders: readonly string[],
  rows: readonly BalanceView[],
  pick: CodePicker,
  current: string,
): string[] => {
  const merged = [...new Set([...placeholders, ...distinctCodes(rows, pick)])];

  return withCurrentValue(merged, current);
};
