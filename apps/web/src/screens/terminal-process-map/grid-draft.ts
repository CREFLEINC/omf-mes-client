import type { ApiError, components } from '@omf-mes/api-client';

import {
  ALL_CLOSED,
  BUNDLE_FLAGS,
  FLAG_KEYS,
  OPEN_BY_DEFAULT,
  type FlagBundle,
  type FlagKey,
} from './flags';
import type { ProcessRowView } from './types';

type TerminalProcessReplace = components['schemas']['TerminalProcessReplace'];

export type GridDraft = ProcessRowView[];

export const hasProcess = (draft: GridDraft, processId: number): boolean =>
  draft.some((row) => row.processId === processId);

export const addProcesses = (
  draft: GridDraft,
  entries: readonly { value: string; label: string }[],
): GridDraft =>
  entries.reduce((next, entry) => addProcess(next, Number(entry.value), entry.label), draft);

export const addProcess = (draft: GridDraft, processId: number, processName: string): GridDraft => {
  if (hasProcess(draft, processId)) return draft;

  const row = { processId, processName, ...ALL_CLOSED };
  for (const key of FLAG_KEYS) row[key] = true;

  return [...draft, row];
};

export const removeProcess = (draft: GridDraft, processId: number): GridDraft =>
  draft.filter((row) => row.processId !== processId);

export const toggleFlag = (draft: GridDraft, processId: number, key: FlagKey): GridDraft =>
  draft.map((row) => (row.processId === processId ? { ...row, [key]: !row[key] } : row));

export const setBundle = (
  draft: GridDraft,
  processId: number,
  bundle: Exclude<FlagBundle, 'custom'>,
): GridDraft =>
  draft.map((row) => {
    if (row.processId !== processId) return row;

    const next = { ...row };

    for (const key of FLAG_KEYS) next[key] = BUNDLE_FLAGS[bundle].includes(key);

    return next;
  });

export const setRow = (draft: GridDraft, processId: number, open: boolean): GridDraft =>
  draft.map((row) => {
    if (row.processId !== processId) return row;

    const next = { ...row };

    for (const key of FLAG_KEYS) next[key] = open;

    return next;
  });

export const isRowOpen = (row: ProcessRowView): boolean => FLAG_KEYS.every((key) => row[key]);

export const hasNoFlag = (row: ProcessRowView): boolean =>
  FLAG_KEYS.every((key) => OPEN_BY_DEFAULT.includes(key) || !row[key]);

const ROW_FIELD = /^items\[(\d+)\]$/;

export interface SplitRowErrors {
  rows: ReadonlyMap<number, string>;
  rest: ApiError | null;
}

export const splitRowErrors = (
  error: ApiError | null,
  sentProcessIds: readonly number[],
): SplitRowErrors => {
  if (error?.kind !== 'validation') return { rows: new Map(), rest: error };

  const rows = new Map<number, string>();
  const remaining = error.errors.filter((item) => {
    const index = item.field === undefined ? null : ROW_FIELD.exec(item.field)?.[1];
    const processId = index == null ? undefined : sentProcessIds[Number(index)];
    if (processId === undefined || rows.has(processId)) return true;
    rows.set(processId, item.message);
    return false;
  });

  return {
    rows,
    rest: remaining.length === 0 ? null : { ...error, errors: remaining },
  };
};

export const isDirty = (draft: GridDraft, original: GridDraft): boolean => {
  if (draft.length !== original.length) return true;

  const byId = new Map(original.map((row) => [row.processId, row]));

  return draft.some((row) => {
    const before = byId.get(row.processId);

    if (before === undefined) return true;

    return FLAG_KEYS.some((key) => row[key] !== before[key]);
  });
};

export const toReplaceBody = (draft: GridDraft): TerminalProcessReplace => ({
  items: draft.map((row) => {
    const line: TerminalProcessReplace['items'][number] = { processId: row.processId };

    for (const key of FLAG_KEYS) line[key] = row[key];

    return line;
  }),
});
