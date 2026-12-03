import { useEffect, useState } from 'react';

import {
  EMPTY_LINE_DRAFTS,
  setDraftQty,
  setDraftReason,
  type LineDrafts,
} from '../stocktaking/line-draft';
import { toApiError } from '../../patterns/request';
import { useInventoryCountDetail } from '../stocktaking/queries';
import type { CountDetailView } from '../stocktaking/types';
import { useWarehouseCounts } from './count-queries';

/**
 * 현황 관리 안의 재고실사 상태(omf-all-around#393) — 고른 실사 · 실물 수량 입력 · 이번에 마감한 실사.
 *
 * **고른 실사**는 주소의 `ct`가 정한다. 없으면 그 창고의 **진행 중 실사 중 가장 최근 것**이다(명세 0장 3) —
 * 주소에 적지 않는다(기본값은 주소에 적지 않는다는 이 화면의 규칙과 같다).
 *
 * **입력**은 실사 줄 번호마다 든다(`line-draft.ts`) — 주소에 싣지 않는다. 고른 실사가 바뀌면 비운다.
 */
export interface StockCountState {
  /** 이 창고에 진행 중 실사가 있는가 — 「실사 이력」 탭 이름 옆 「진행 중」. */
  hasInProgress: boolean;
  selectedCountId: number | null;
  detail: CountDetailView | undefined;
  detailQuery: ReturnType<typeof useInventoryCountDetail>;
  /** 주소의 실사를 찾지 못했다(404) — 안내를 낸다. */
  isNotFound: boolean;
  /** 고른 실사가 마감됐는가 — 서버 요약의 「이미 마감」이나 이번에 마감한 것. */
  isClosed: boolean;
  /** 고른 실사가 진행 중인가 — 입력 · 「실사」 칸 · 블라인드 가림이 이 값에 걸린다. */
  isActive: boolean;
  isBlind: boolean;
  drafts: LineDrafts;
  changeQty: (inventoryCountLineId: number, text: string) => void;
  changeReason: (inventoryCountLineId: number, code: string) => void;
  clearDrafts: (lineIds?: readonly number[]) => void;
  markClosed: (inventoryCountId: number) => void;
}

/**
 * 없는 실사(404)인가. 서버는 404에 화면 오류 봉투(`errors[]`)를 실어 보내 `http`가 아닌 갈래로 풀릴 수 있다(실측
 * 2026-12-03 — `NOT_FOUND`) — 갈래와 상관없이 상태 404로 가른다.
 */
const isNotFoundError = (error: unknown): boolean => {
  const apiError = toApiError(error);

  return 'status' in apiError && apiError.status === 404;
};

export const useStockCount = ({
  enabled,
  warehouseId,
  urlCountId,
}: {
  enabled: boolean;
  warehouseId: number | null;
  urlCountId: number | null;
}): StockCountState => {
  const latest = useWarehouseCounts(
    enabled && warehouseId !== null ? { warehouseId, inProgressOnly: true, size: 1 } : null,
  );
  const latestId = latest.data?.items[0]?.inventoryCountId ?? null;
  const selectedCountId = enabled ? (urlCountId ?? latestId) : null;

  const detailQuery = useInventoryCountDetail(selectedCountId);
  const detail = detailQuery.data;
  const [closedCountId, setClosedCountId] = useState<number | null>(null);
  const [drafts, setDrafts] = useState<LineDrafts>(EMPTY_LINE_DRAFTS);

  /* 고른 실사가 바뀌면 입력을 비운다 — 입력은 그 실사의 줄에 매인 값이다. */
  useEffect(() => {
    setDrafts(EMPTY_LINE_DRAFTS);
  }, [selectedCountId]);

  const isClosed =
    detail !== undefined &&
    (detail.summary.closeBlockedReasonCode === 'ALREADY_CLOSED' ||
      closedCountId === selectedCountId);

  return {
    hasInProgress: (latest.data?.page.total ?? 0) > 0,
    selectedCountId,
    detail,
    detailQuery,
    isNotFound: detailQuery.isError && isNotFoundError(detailQuery.error),
    isClosed,
    isActive: detail !== undefined && !isClosed,
    isBlind: detail !== undefined && !isClosed && detail.count.blindCount,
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
