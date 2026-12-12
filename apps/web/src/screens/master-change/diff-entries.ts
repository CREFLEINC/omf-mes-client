import { formatValue } from './event-format';
import type { FreeFormValues } from './types';

export interface DiffEntry {
  key: string;
  before: string | null;
  after: string | null;
  changed: boolean;
}

export const toValueKeys = (
  before: FreeFormValues | null | undefined,
  after: FreeFormValues | null | undefined,
): string[] => {
  const keys = Object.keys(before ?? {});
  const seen = new Set(keys);

  for (const key of Object.keys(after ?? {})) {
    if (seen.has(key)) continue;

    seen.add(key);
    keys.push(key);
  }

  return keys;
};

export const toDiffEntries = (
  before: FreeFormValues | null | undefined,
  after: FreeFormValues | null | undefined,
): DiffEntry[] =>
  toValueKeys(before, after).map((key) => {
    const beforeText = formatValue(before?.[key]);
    const afterText = formatValue(after?.[key]);

    return {
      key,
      before: beforeText,
      after: afterText,
      changed: beforeText !== afterText,
    };
  });
