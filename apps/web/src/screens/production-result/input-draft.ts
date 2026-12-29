import type { DefectRowDraft } from './defect-draft';

export const INPUT_DRAFT_STORAGE_KEY = 'omf-mes.production-result.input-draft';

export const MAX_AGE_MS = 12 * 60 * 60 * 1000;

const MAX_DRAFTS = 20;

export interface InputDraft {
  lotId: number | null;
  goodQty: string;
  defectRows: DefectRowDraft[];
  restoredRejections?: string[];
}

interface StoredDraft extends InputDraft {
  at: number;
}

type Stored = Record<string, StoredDraft>;

const keyOf = (workerNo: string, workOrderId: number): string =>
  `${workerNo}|${String(workOrderId)}`;

const readAll = (): Stored => {
  try {
    const raw = globalThis.sessionStorage.getItem(INPUT_DRAFT_STORAGE_KEY);
    if (raw === null) return {};
    const parsed: unknown = JSON.parse(raw);

    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Stored)
      : {};
  } catch {
    return {};
  }
};

const writeAll = (stored: Stored): void => {
  try {
    if (Object.keys(stored).length === 0) {
      globalThis.sessionStorage.removeItem(INPUT_DRAFT_STORAGE_KEY);
      return;
    }
    globalThis.sessionStorage.setItem(INPUT_DRAFT_STORAGE_KEY, JSON.stringify(stored));
  } catch {}
};

const isDefectRow = (value: unknown): value is DefectRowDraft => {
  if (typeof value !== 'object' || value === null) return false;
  const row = value as DefectRowDraft;

  return (
    typeof row.key === 'string' &&
    typeof row.qty === 'string' &&
    (row.defectCodeId === null || typeof row.defectCodeId === 'number')
  );
};

const isStoredDraft = (value: unknown): value is StoredDraft => {
  if (typeof value !== 'object' || value === null) return false;
  const draft = value as StoredDraft;

  return (
    (draft.lotId === null || typeof draft.lotId === 'number') &&
    typeof draft.goodQty === 'string' &&
    Array.isArray(draft.defectRows) &&
    draft.defectRows.every(isDefectRow) &&
    (draft.restoredRejections === undefined || Array.isArray(draft.restoredRejections)) &&
    typeof draft.at === 'number'
  );
};

export const readInputDraft = (
  workerNo: string,
  workOrderId: number,
  now: number = Date.now(),
): InputDraft | null => {
  const draft = readAll()[keyOf(workerNo, workOrderId)];
  if (!isStoredDraft(draft) || now - draft.at > MAX_AGE_MS) return null;

  return {
    lotId: draft.lotId,
    goodQty: draft.goodQty,
    defectRows: draft.defectRows,
    ...(draft.restoredRejections === undefined
      ? {}
      : { restoredRejections: draft.restoredRejections }),
  };
};

export const keepInputDraft = (
  workerNo: string,
  workOrderId: number,
  draft: InputDraft | null,
  now: number = Date.now(),
): void => {
  const stored = readAll();
  const key = keyOf(workerNo, workOrderId);
  if (draft === null) {
    if (!(key in stored)) return;
    delete stored[key];
    writeAll(stored);
    return;
  }
  delete stored[key];
  stored[key] = { ...draft, at: now };
  const keys = Object.keys(stored);
  for (const old of keys.slice(0, Math.max(0, keys.length - MAX_DRAFTS))) delete stored[old];
  writeAll(stored);
};

export const nextDefectKeyAfter = (rows: readonly DefectRowDraft[]): number =>
  rows.reduce((max, row) => {
    const match = /^defect-(\d+)$/.exec(row.key);

    return match === null ? max : Math.max(max, Number(match[1]) + 1);
  }, 1);
