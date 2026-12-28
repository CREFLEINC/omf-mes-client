import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { stockAdjustKeys } from '../stock-adjust/queries';
import { EMPTY_LINE_DRAFTS, type LineDrafts } from '../stocktaking/line-draft';
import { toOccurredAt } from '../stocktaking/line-replace-request';
import { countKeys, useInventoryCountDetail } from '../stocktaking/queries';
import type { CountDetailView } from '../stocktaking/types';
import { postedCountLineKeys, useBookAtEntry, useWarehouseCounts } from './count-queries';
import {
  lineStartOf,
  patchLineDraft,
  withBookAtEntry,
  type CountLine,
  type LineStart,
  type LineStarts,
} from './count-lines';

export interface StockCountState {
  column: {
    countId: number | null;
    isActive: boolean;
    isBlind: boolean;
    detail: CountDetailView | undefined;
    isClosed: boolean;
    refetch: () => void;
  };
  inProgress: readonly { inventoryCountId: number; inventoryCountNo: string }[];
  chooseCount: (inventoryCountId: number) => void;
  drafts: LineDrafts;
  starts: LineStarts;
  changeQty: (line: CountLine, text: string) => void;
  changeReason: (line: CountLine, code: string) => void;
  clearDrafts: (lineIds?: readonly number[]) => void;
  markClosed: (inventoryCountId: number) => void;
}

const IN_PROGRESS_CHOICES = 20;
const NO_STARTS: LineStarts = {};
const NO_COUNTS: readonly { inventoryCountId: number; inventoryCountNo: string }[] = [];

const useRefreshOnCountChange = (
  countId: number | null,
  detail: CountDetailView | undefined,
  readAt: number,
): void => {
  const { etags } = useApiClient();
  const queryClient = useQueryClient();
  const seen = useRef<{ countId: number; mark: string } | null>(null);

  useEffect(() => {
    if (countId === null || detail === undefined) return;

    const version = etags.ifMatch(`/inventory/counts/${String(countId)}`) ?? '';
    const mark = JSON.stringify([version, detail.summary]);
    const last = seen.current;

    seen.current = { countId, mark };
    if (last === null || last.countId !== countId || last.mark === mark) return;

    void queryClient.invalidateQueries({ queryKey: countKeys.linesOf(countId) });
    void queryClient.invalidateQueries({ queryKey: countKeys.lists });
    void queryClient.invalidateQueries({ queryKey: postedCountLineKeys.of(countId) });
    void queryClient.invalidateQueries({ queryKey: stockAdjustKeys.varianceLines(countId) });
  }, [countId, detail, readAt, etags, queryClient]);
};

export const useStockCount = ({
  enabled,
  warehouseId,
}: {
  enabled: boolean;
  warehouseId: number | null;
}): StockCountState => {
  const inProgressQuery = useWarehouseCounts(
    enabled && warehouseId !== null
      ? { warehouseId, inProgressOnly: true, size: IN_PROGRESS_CHOICES }
      : null,
  );
  const inProgress = enabled ? (inProgressQuery.data?.items ?? NO_COUNTS) : NO_COUNTS;
  const [chosenCountId, setChosenCountId] = useState<number | null>(null);
  const columnCountId =
    inProgress.find((count) => count.inventoryCountId === chosenCountId)?.inventoryCountId ??
    inProgress[0]?.inventoryCountId ??
    null;

  const [drafts, setDrafts] = useState<LineDrafts>(EMPTY_LINE_DRAFTS);
  const columnDetailQuery = useInventoryCountDetail(columnCountId, {
    isWatching: Object.keys(drafts).length === 0,
  });
  const columnDetail = columnDetailQuery.data;
  useRefreshOnCountChange(columnCountId, columnDetail, columnDetailQuery.dataUpdatedAt);
  const [closedCountId, setClosedCountId] = useState<number | null>(null);
  const [starts, setStarts] = useState<LineStarts>(NO_STARTS);
  const findBookAtEntry = useBookAtEntry();
  const rememberStart = (line: CountLine) => {
    setStarts((prev) =>
      line.inventoryCountLineId in prev
        ? prev
        : { ...prev, [line.inventoryCountLineId]: lineStartOf(line) },
    );
  };

  useEffect(() => {
    setDrafts(EMPTY_LINE_DRAFTS);
    setStarts(NO_STARTS);
  }, [columnCountId]);

  const isColumnClosed =
    columnDetail !== undefined &&
    (columnDetail.summary.closeBlockedReasonCode === 'ALREADY_CLOSED' ||
      closedCountId === columnCountId);
  const isColumnActive = columnDetail !== undefined && !isColumnClosed;

  return {
    column: {
      countId: columnCountId,
      isActive: isColumnActive,
      isBlind: isColumnActive && columnDetail.count.blindCount,
      detail: columnDetail,
      isClosed: isColumnClosed,
      refetch: () => {
        void columnDetailQuery.refetch();
      },
    },
    inProgress,
    chooseCount: setChosenCountId,
    drafts,
    starts,
    changeQty: (line, text) => {
      const now = new Date();

      rememberStart(line);
      setDrafts((prev) => patchLineDraft(prev, line, { countedQty: text }, now));

      if (columnCountId === null || columnDetail?.count.blindCount !== false) return;

      findBookAtEntry(columnCountId, line, (book) => {
        setDrafts((prev) =>
          withBookAtEntry(prev, line.inventoryCountLineId, toOccurredAt(now), book),
        );
      });
    },
    changeReason: (line, code) => {
      rememberStart(line);
      setDrafts((prev) => patchLineDraft(prev, line, { varianceReason: code }));
    },
    clearDrafts: (lineIds) => {
      if (lineIds === undefined) {
        setDrafts(EMPTY_LINE_DRAFTS);
        setStarts(NO_STARTS);

        return;
      }

      setStarts((prev) => {
        const next: Record<number, LineStart> = { ...prev };

        for (const id of lineIds) delete next[id];

        return next;
      });

      setDrafts((prev) => {
        const next: Record<number, LineDrafts[number]> = { ...prev };

        for (const id of lineIds) delete next[id];

        return next;
      });
    },
    markClosed: setClosedCountId,
  };
};
