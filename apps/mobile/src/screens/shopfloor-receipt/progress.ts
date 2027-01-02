import { useCallback, useEffect, useRef, useState } from 'react';

import { readLocal, removeLocal, writeLocal } from '../../patterns/local-store';
import { NO_PLACES, type LinePlace, type LinePlaces } from './placing';
import { isBlank, remainingOf, type DraftLine, type GoodsIssueLine } from './receipt';

export const PROGRESS_KEY = 'shopfloor-receipt-progress';

export interface ReceiptTarget {
  goodsIssueNo: string;
  cartNo: number | null;
  workOrderId: number | null;
  destinationLocationId: number | null;
  lineCount: number;
  settledLots?: number;
  placeable: boolean;
}

export interface ReceiptProgress {
  goodsIssueId: number;
  workerNo: string;
  lines: DraftLine[];
  confirmedIds: number[];
  editedIds: number[];
  places: [number, LinePlace][];
  target?: ReceiptTarget;
  queuedKey?: string;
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

const MAX_SAVED = 50;

const readProgress = async (): Promise<ReceiptProgress[]> => {
  try {
    const saved: unknown = JSON.parse((await readLocal(PROGRESS_KEY)) ?? '[]');

    return [saved].flat().filter(isProgress);
  } catch {
    return [];
  }
};

const isSameWork = (a: ReceiptProgress, b: ReceiptProgress): boolean =>
  a.goodsIssueId === b.goodsIssueId && a.workerNo === b.workerNo;

export const confirmedCountOf = (
  progress: ReceiptProgress,
  issueLines?: readonly GoodsIssueLine[],
): number =>
  progress.lines.filter(
    (line) =>
      !isBlank(line) &&
      (issueLines === undefined ||
        issueLines.some(
          (each) =>
            each.goodsIssueLineId === line.goodsIssueLineId && remainingOf(each) === line.issuedQty,
        )),
  ).length;

export const useSavedProgress = () => {
  const [saved, setSaved] = useState<readonly ReceiptProgress[]>([]);
  const latest = useRef(saved);
  const loading = useRef<Promise<void> | null>(null);
  const forgotten = useRef(new Set<number>());

  const replace = useCallback((next: readonly ReceiptProgress[]) => {
    latest.current = next;
    setSaved(next);
  }, []);

  const store = useCallback(
    (next: readonly ReceiptProgress[]) => {
      replace(next);
      void (loading.current ?? Promise.resolve())
        .then(() =>
          latest.current.length === 0
            ? removeLocal(PROGRESS_KEY)
            : writeLocal(PROGRESS_KEY, JSON.stringify(latest.current)),
        )
        .catch(() => undefined);
    },
    [replace],
  );

  useEffect(() => {
    loading.current = readProgress().then((stored) => {
      replace([
        ...stored.filter(
          (each) =>
            !forgotten.current.has(each.goodsIssueId) &&
            !latest.current.some((mine) => isSameWork(mine, each)),
        ),
        ...latest.current,
      ]);
    });
  }, [replace]);

  const find = useCallback(
    (goodsIssueId: number, workerNo: string | undefined): ReceiptProgress | null =>
      latest.current.find(
        (each) => each.goodsIssueId === goodsIssueId && each.workerNo === workerNo,
      ) ?? null,
    [],
  );

  const keep = useCallback(
    (progress: ReceiptProgress) => {
      forgotten.current.delete(progress.goodsIssueId);
      const queuedKey = latest.current.find((each) => isSameWork(each, progress))?.queuedKey;
      store(
        [
          ...latest.current.filter((each) => !isSameWork(each, progress)),
          queuedKey === undefined ? progress : { ...progress, queuedKey },
        ].slice(-MAX_SAVED),
      );
    },
    [store],
  );

  const markQueued = useCallback(
    (goodsIssueId: number, workerNo: string, queuedKey: string | null) => {
      store(
        latest.current.map(({ queuedKey: before, ...each }) => {
          const key =
            each.goodsIssueId === goodsIssueId && each.workerNo === workerNo ? queuedKey : before;

          return key === null || key === undefined ? each : { ...each, queuedKey: key };
        }),
      );
    },
    [store],
  );

  const forget = useCallback(
    (goodsIssueId: number) => {
      forgotten.current.add(goodsIssueId);
      store(latest.current.filter((each) => each.goodsIssueId !== goodsIssueId));
    },
    [store],
  );

  return { saved, find, keep, markQueued, forget };
};

export const resumeLines = (
  progress: ReceiptProgress | null,
  lines: DraftLine[],
): {
  lines: DraftLine[];
  confirmedIds: number[];
  editedIds: number[];
  places: LinePlaces;
  dropped: number;
} => {
  if (progress === null) {
    return { lines, confirmedIds: [], editedIds: [], places: NO_PLACES, dropped: 0 };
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
    dropped: progress.queuedKey === undefined ? progress.lines.length - resumed.size : 0,
  };
};
