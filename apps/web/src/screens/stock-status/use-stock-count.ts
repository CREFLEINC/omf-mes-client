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
import { lineStartOf, type CountLine, type LineStart, type LineStarts } from './count-lines';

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
  /** 고친 줄마다 처음 고칠 때의 서버 값 — 저장 직전 남의 변경을 가른다(PR #1881 리뷰). */
  starts: LineStarts;
  changeQty: (line: CountLine, text: string) => void;
  changeReason: (line: CountLine, code: string) => void;
  clearDrafts: (lineIds?: readonly number[]) => void;
  /**
   * 고친 줄의 시작 값을 방금 다시 읽은 서버 값으로 바꾼다 — 충돌 뒤 [최신 불러오기]로 남의 값을 확인했으면 친 값은 두고
   * 다음 저장의 기준을 새로 잡는다(PR #1881 재리뷰). 고치지 않은 줄은 건드리지 않는다.
   */
  rebaseStarts: (lines: readonly CountLine[]) => void;
  markClosed: (inventoryCountId: number) => void;
}

/** 한 창고의 진행 중 실사를 고르는 선택지 수 — 서버는 겹쳐 열 수 있지만 화면은 하나만 열게 해 몇 개를 넘지 않는다. */
const IN_PROGRESS_CHOICES = 20;
const NO_STARTS: LineStarts = {};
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
  const [starts, setStarts] = useState<LineStarts>(NO_STARTS);
  /* 처음 고칠 때 한 번만 적는다 — 그 뒤 줄이 다시 읽혀도 기준이 바뀌지 않는다. */
  const rememberStart = (line: CountLine) => {
    setStarts((prev) =>
      line.inventoryCountLineId in prev
        ? prev
        : { ...prev, [line.inventoryCountLineId]: lineStartOf(line) },
    );
  };

  /* 실사가 바뀌면 입력을 비운다 — 입력은 그 실사의 줄에 매인 값이다. */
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
      rememberStart(line);
      setDrafts((prev) => setDraftQty(prev, line.inventoryCountLineId, text));
    },
    changeReason: (line, code) => {
      rememberStart(line);
      setDrafts((prev) => setDraftReason(prev, line.inventoryCountLineId, code));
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
    rebaseStarts: (lines) => {
      setStarts((prev) => {
        const next: Record<number, LineStart> = { ...prev };

        for (const line of lines) {
          if (line.inventoryCountLineId in prev) next[line.inventoryCountLineId] = lineStartOf(line);
        }

        return next;
      });
    },
    markClosed: setClosedCountId,
  };
};
