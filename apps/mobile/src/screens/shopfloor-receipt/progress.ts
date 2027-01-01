import { readLocal, removeLocal, writeLocal } from '../../patterns/local-store';
import { NO_PLACES, type LinePlace, type LinePlaces } from './placing';
import type { DraftLine } from './receipt';

export const PROGRESS_KEY = 'shopfloor-receipt-progress';

export interface ReceiptProgress {
  goodsIssueId: number;
  workerNo: string;
  lines: DraftLine[];
  confirmedIds: number[];
  editedIds: number[];
  places: [number, LinePlace][];
}

const isProgress = (value: unknown): value is ReceiptProgress => {
  if (typeof value !== 'object' || value === null) return false;

  const progress = value as Partial<ReceiptProgress>;

  return (
    typeof progress.goodsIssueId === 'number' &&
    typeof progress.workerNo === 'string' &&
    Array.isArray(progress.lines) &&
    Array.isArray(progress.confirmedIds) &&
    Array.isArray(progress.editedIds) &&
    Array.isArray(progress.places)
  );
};

export const readProgress = async (): Promise<ReceiptProgress | null> => {
  try {
    const saved: unknown = JSON.parse((await readLocal(PROGRESS_KEY)) ?? 'null');

    return isProgress(saved) ? saved : null;
  } catch {
    return null;
  }
};

export const writeProgress = (progress: ReceiptProgress): Promise<void> =>
  writeLocal(PROGRESS_KEY, JSON.stringify(progress)).catch(() => undefined);

export const removeProgress = (): Promise<void> => removeLocal(PROGRESS_KEY).catch(() => undefined);

export const resumeLines = (
  progress: ReceiptProgress | null,
  goodsIssueId: number,
  workerNo: string | undefined,
  lines: DraftLine[],
): { lines: DraftLine[]; confirmedIds: number[]; editedIds: number[]; places: LinePlaces } => {
  if (progress?.goodsIssueId !== goodsIssueId || progress.workerNo !== workerNo) {
    return { lines, confirmedIds: [], editedIds: [], places: NO_PLACES };
  }

  const resumed = new Map<number, DraftLine>();
  for (const line of lines) {
    const saved = progress.lines.find(
      (each) =>
        each.goodsIssueLineId === line.goodsIssueLineId &&
        each.lotId === line.lotId &&
        each.issuedQty === line.issuedQty,
    );
    if (saved !== undefined) resumed.set(line.goodsIssueLineId, saved);
  }

  return {
    lines: lines.map((line) => resumed.get(line.goodsIssueLineId) ?? line),
    confirmedIds: progress.confirmedIds.filter((id) => resumed.has(id)),
    editedIds: progress.editedIds.filter((id) => resumed.has(id)),
    places: new Map(progress.places.filter(([id]) => resumed.has(id))),
  };
};
