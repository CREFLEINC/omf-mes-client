import { useEffect, useState } from 'react';

import {
  EMPTY_LINE_DRAFTS,
  setDraftQty,
  setDraftReason,
  type LineDrafts,
} from '../stocktaking/line-draft';
import { useInventoryCountDetail } from '../stocktaking/queries';
import type { CountDetailView } from '../stocktaking/types';
import { useWarehouseCounts } from './count-queries';

/**
 * 현황 관리 안의 재고실사 상태(omf-all-around#393) — 창고의 진행 중 실사 · 실물 수량 입력 · 이번에 마감한 실사.
 *
 * **왼쪽 「실사」 칸 · 블라인드 가림 · 정보 탭 「실사 정보」 · [실사 입력]**은 그 창고의 **진행 중 실사 중 가장 최근 것**을
 * 쓴다(명세 0장 3 · 사용자 지시 2026-12-03). 주소에 적지 않는다 — 지난 실사는 [실사 이력] 창에서 조회만 한다.
 *
 * **입력**은 실사 줄 번호마다 든다(`line-draft.ts`) — 주소에 싣지 않는다. 실사가 바뀌면 비운다.
 */
export interface StockCountState {
  /** 그 창고의 진행 중 실사(가장 최근). */
  column: {
    countId: number | null;
    isActive: boolean;
    isBlind: boolean;
    /** 그 실사의 상세 — 정보 탭 「실사 정보」가 쓴다(사용자 지시 2026-12-03). */
    detail: CountDetailView | undefined;
    isClosed: boolean;
    refetch: () => void;
  };
  /**
   * 그 창고의 진행 중 실사 모두(최근 것이 먼저) — 둘 이상이면 「실사 정보」 제목 줄에서 고른다(QA A1). 고른 실사를
   * 왼쪽 「실사」 칸 · 입력 · 마감이 함께 따른다.
   */
  inProgress: readonly { inventoryCountId: number; inventoryCountNo: string }[];
  chooseCount: (inventoryCountId: number) => void;
  drafts: LineDrafts;
  changeQty: (inventoryCountLineId: number, text: string) => void;
  changeReason: (inventoryCountLineId: number, code: string) => void;
  clearDrafts: (lineIds?: readonly number[]) => void;
  markClosed: (inventoryCountId: number) => void;
}

/** 한 창고의 진행 중 실사를 고르는 선택지 수 — 서버는 겹쳐 열 수 있지만 화면은 하나만 열게 해 몇 개를 넘지 않는다. */
const IN_PROGRESS_CHOICES = 20;
const NO_COUNTS: readonly { inventoryCountId: number; inventoryCountNo: string }[] = [];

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
  /* 고른 실사가 그 창고의 진행 중 목록에 없으면(창고가 바뀜 · 마감됨) 가장 최근 것으로 돌아간다. */
  const [chosenCountId, setChosenCountId] = useState<number | null>(null);
  const columnCountId =
    inProgress.find((count) => count.inventoryCountId === chosenCountId)?.inventoryCountId ??
    inProgress[0]?.inventoryCountId ??
    null;

  const columnDetailQuery = useInventoryCountDetail(columnCountId);
  const columnDetail = columnDetailQuery.data;
  const [closedCountId, setClosedCountId] = useState<number | null>(null);
  const [drafts, setDrafts] = useState<LineDrafts>(EMPTY_LINE_DRAFTS);

  /* 실사가 바뀌면 입력을 비운다 — 입력은 그 실사의 줄에 매인 값이다. */
  useEffect(() => {
    setDrafts(EMPTY_LINE_DRAFTS);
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
    changeQty: (inventoryCountLineId, text) => {
      setDrafts((prev) => setDraftQty(prev, inventoryCountLineId, text));
    },
    changeReason: (inventoryCountLineId, code) => {
      setDrafts((prev) => setDraftReason(prev, inventoryCountLineId, code));
    },
    clearDrafts: (lineIds) => {
      if (lineIds === undefined) {
        setDrafts(EMPTY_LINE_DRAFTS);

        return;
      }

      setDrafts((prev) => {
        const next: Record<number, LineDrafts[number]> = { ...prev };

        for (const id of lineIds) delete next[id];

        return next;
      });
    },
    markClosed: setClosedCountId,
  };
};
