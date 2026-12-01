import type { components, FourMChangeForward } from '@omf-mes/api-client';

type Lot = components['schemas']['Lot'];

/** 005 FR-035 — 입하 LOT 칸(`inboundLotId` · `inboundLotNo`)이 실린 모양. */
type LotQualityStatusResponse = components['schemas']['LotQualityStatus'];
type LotDetailResponse = components['schemas']['LotDetailResponse'];
type LotStatusSummaryResponse = components['schemas']['LotStatusSummary'];
type LotHoldResponse = components['schemas']['LotHold'];
type LotHoldEventResponse = components['schemas']['LotHoldEvent'];
type LotStatusEventResponse = components['schemas']['LotStatusHistoryEvent'];

export interface LotStatusRow {
  lotId: number;
  lotNo: string;
  itemId: number;
  lotTypeCode: string | null;
  lotStatusCode: string;
  warehouseId: number | null;
  locationId: number | null;
  onHandQty: number | null;
  heldQty: number | null;
  availableQty: number | null;
  uomId: number | null;
  openHoldCount: number | null;
  fullyHeld: boolean;
  latestTransitionAt: string | null;
  latestReasonCode: string | null;
  /** 005 FR-035 — 자재 관리 LOT 의 입하 LOT. 입하 LOT 이 없는 LOT(생산 · 재생)은 null — 표는 빈칸. */
  inboundLotId: number | null;
  inboundLotNo: string | null;
  /** 피처 018 FR-016 — 반제품 줄의 남은 수량(서버 셈). 반제품이 아니거나 칸이 없으면 null. */
  wipRemainingQty: number | null;
}

export const toLotStatusRow = (value: LotQualityStatusResponse): LotStatusRow => ({
  lotId: value.lotId,
  lotNo: value.lotNo,
  itemId: value.itemId,
  lotTypeCode: value.lotTypeCode ?? null,
  lotStatusCode: value.lotStatusCode,
  warehouseId: value.warehouseId ?? null,
  locationId: value.locationId ?? null,
  onHandQty: value.onHandQty ?? null,
  heldQty: value.heldQty ?? null,
  availableQty: value.availableQty ?? null,
  uomId: value.uomId ?? null,
  openHoldCount: value.openHoldCount ?? null,
  fullyHeld: value.fullyHeld,
  latestTransitionAt: value.latestTransitionAt ?? null,
  latestReasonCode: value.latestReasonCode ?? null,
  inboundLotId: value.inboundLotId ?? null,
  inboundLotNo: value.inboundLotNo ?? null,
  wipRemainingQty: value.wipRemainingQty ?? null,
});

const toIdentityKey = (value: number | null): string => (value === null ? '-' : String(value));

export const lotStatusRowKey = (row: LotStatusRow): string =>
  [row.lotId, row.warehouseId, row.locationId].map(toIdentityKey).join(':');

export interface LotDetailView {
  lotNo: string;
  itemId: number;
  lotTypeCode: string;
  statusCode: string;
  initialQty: number;
  uomId: number | null;
  manufacturedAt: string | null;
  expiryDate: string | null;
  /** 생산 LOT 이면 `WORK_ORDER` 와 그 W/O id — 4M 변경 자재 투입(W/O 단위 추정)을 부른다(omf-all-around#63). */
  sourceTypeCode: string;
  sourceId: number;
  /** IQC 에서 적은 4M 변경품(서버 선행 P-86). 아니면 `null`. */
  fourMChange: FourMChangeForward | null;
  /** 부분 출고로 떼어 낸 분할 LOT 이면 그 부모·분할 시각·출고(008 · contracts §7). 아니면 `null`. */
  split: LotSplitView | null;
  /** 이 LOT 에서 나온 분할 LOT 수(자손 전체). */
  splitChildCount: number;
  /**
   * 생산 LOT 분리(피처 013) — 자식이면 자기 분리(CHILD), 원래 LOT 이면 가장 최근 분리(PARENT). 아니면 `null`.
   */
  productSplit: ProductLotSplitView | null;
  /** 공정 반제품 LOT(`lotTypeCode=WIP` · 피처 016)이면 생산 공정과 실적 · 남은 투입 가능 수량. 아니면 `null`. */
  wip: LotWipView | null;
}

export interface LotWipView {
  /** 만든 공정 — 서버가 원천 W/O 에서 읽는다. 받지 못했으면 `null`. */
  operation: NonNullable<Lot['producedOperation']> | null;
  producedQty: number | null;
  remainingQty: number | null;
  /**
   * 피처 018 FR-019 — 수량 내역(서버 LOT 상세 그대로). 투입 합 · 길별 · 옛 자동 연결 · 조정(부호 그대로, 0 이하) · 생산일.
   * 칸이 없는 응답(옛 서버)이면 `null` — 상자 대신 016 의 「남은 투입 가능」 한 줄로 보인다.
   */
  quantities: LotWipQuantities | null;
  producedOn: string | null;
}

export interface LotWipQuantities {
  inputQty: number;
  byPath: { SCAN: number; LIST: number; ADMIN_CONFIRM: number; LEGACY: number };
  chainedQty: number;
  adjustedQty: number;
}

const toWipQuantities = (lot: Lot): LotWipQuantities | null =>
  lot.wipInputQty === undefined ||
  lot.wipInputByPath === undefined ||
  lot.wipProducedQty === undefined ||
  lot.wipProducedQty === null
    ? null
    : {
        inputQty: lot.wipInputQty,
        byPath: lot.wipInputByPath,
        chainedQty: lot.wipChainedQty ?? 0,
        adjustedQty: lot.wipAdjustedQty ?? 0,
      };

const toWipView = (lot: Lot): LotWipView | null =>
  lot.lotTypeCode === 'WIP'
    ? {
        operation: lot.producedOperation ?? null,
        producedQty: lot.wipProducedQty ?? null,
        remainingQty: lot.wipRemainingQty ?? null,
        quantities: toWipQuantities(lot),
        producedOn: lot.producedOn ?? null,
      }
    : null;

export type ProductLotSplitView = NonNullable<Lot['productLotSplit']>;

export interface LotSplitView {
  parentLotId: number;
  parentLotNo: string;
  splitAt: string;
  goodsIssue: { goodsIssueNo: string; lineNo: number } | null;
}

/** 분할 LOT 인가 — 부모와 분할 시각이 함께 있을 때만(옛 처분 선별 분할은 출고가 없을 수 있다). */
const toSplitView = (lot: Lot): LotSplitView | null =>
  lot.parentLotId === null ||
  lot.parentLotId === undefined ||
  lot.parentLotNo === null ||
  lot.parentLotNo === undefined ||
  lot.splitAt === null ||
  lot.splitAt === undefined
    ? null
    : {
        parentLotId: lot.parentLotId,
        parentLotNo: lot.parentLotNo,
        splitAt: lot.splitAt,
        goodsIssue:
          lot.splitGoodsIssue === null || lot.splitGoodsIssue === undefined
            ? null
            : {
                goodsIssueNo: lot.splitGoodsIssue.goodsIssueNo,
                lineNo: lot.splitGoodsIssue.lineNo,
              },
      };

export const toLotDetailView = ({ lot }: LotDetailResponse): LotDetailView => ({
  lotNo: lot.lotNo,
  itemId: lot.itemId,
  lotTypeCode: lot.lotTypeCode,
  statusCode: lot.statusCode,
  initialQty: lot.initialQty,
  uomId: lot.uomId ?? null,
  manufacturedAt: lot.manufacturedAt ?? null,
  expiryDate: lot.expiryDate ?? null,
  sourceTypeCode: lot.sourceTypeCode,
  sourceId: lot.sourceId,
  fourMChange: (lot as Lot).fourMChange ?? null,
  split: toSplitView(lot),
  splitChildCount: lot.splitChildCount ?? 0,
  productSplit: lot.productLotSplit ?? null,
  wip: toWipView(lot),
});

export interface LotStatusCountView {
  statusCode: string;
  lotCount: number;
  lotTypeCode: string | null;
}

export interface LotStatusSummaryView {
  counts: readonly LotStatusCountView[];
  asOf: string;
  outOfScopeCount: number | null;
}

export const toLotStatusSummaryView = (value: LotStatusSummaryResponse): LotStatusSummaryView => ({
  counts: value.counts.map((count) => ({
    statusCode: count.statusCode,
    lotCount: count.lotCount,
    lotTypeCode: count.lotTypeCode ?? null,
  })),
  asOf: value.asOf,
  outOfScopeCount: value.outOfScopeCount ?? null,
});

export interface LotHoldView {
  lotHoldId: number;
  lotId: number;
  lotNo: string | null;
  itemId: number | null;
  holdQty: number | null;
  uomId: number | null;
  reasonCode: string;
  releaseCondition: string | null;
  holdStatusCode: string;
  heldBy: number | null;
  heldAt: string;
  releasedBy: number | null;
  releasedAt: string | null;
  remarks: string | null;
  lotStatusCode: string | null;
}

export const toLotHoldView = (value: LotHoldResponse): LotHoldView => ({
  lotHoldId: value.lotHoldId,
  lotId: value.lotId,
  lotNo: value.lotNo ?? null,
  itemId: value.itemId ?? null,
  holdQty: value.holdQty ?? null,
  uomId: value.uomId ?? null,
  reasonCode: value.reasonCode,
  releaseCondition: value.releaseCondition ?? null,
  holdStatusCode: value.statusCode,
  heldBy: value.heldBy ?? null,
  heldAt: value.heldAt,
  releasedBy: value.releasedBy ?? null,
  releasedAt: value.releasedAt ?? null,
  remarks: value.remarks ?? null,
  lotStatusCode: value.lotStatusCode ?? null,
});

export interface LotHoldEventView {
  lotHoldId: number;
  eventTypeCode: 'HELD' | 'RELEASED';
  occurredAt: string;
  lotId: number;
  lotNo: string;
  itemId: number | null;
  actorId: number | null;
  actorName: string | null;
  reasonCode: string | null;
  holdQty: number | null;
  uomId: number | null;
  releaseCondition: string | null;
  targetLotStatusCode: string | null;
}

export const toLotHoldEventView = (value: LotHoldEventResponse): LotHoldEventView => ({
  lotHoldId: value.lotHoldId,
  eventTypeCode: value.eventTypeCode,
  occurredAt: value.occurredAt,
  lotId: value.lotId,
  lotNo: value.lotNo,
  itemId: value.itemId ?? null,
  actorId: value.actorId ?? null,
  actorName: value.actorName ?? null,
  reasonCode: value.reasonCode ?? null,
  holdQty: value.holdQty ?? null,
  uomId: value.uomId ?? null,
  releaseCondition: value.releaseCondition ?? null,
  targetLotStatusCode: value.targetLotStatusCode ?? null,
});

export type LotStatusTransitionCode = LotStatusEventResponse['transitionCode'];

export interface LotStatusEventView {
  lotStatusHistoryId: number;
  lotId: number;
  lotNo: string;
  fromStatusCode: string | null;
  toStatusCode: string;
  transitionCode: LotStatusTransitionCode;
  reason: string | null;
  changedBy: number | null;
  changedWorkerId: number | null;
  changedAt: string;
}

export const toLotStatusEventView = (value: LotStatusEventResponse): LotStatusEventView => ({
  lotStatusHistoryId: value.lotStatusHistoryId,
  lotId: value.lotId,
  lotNo: value.lotNo ?? '',
  fromStatusCode: value.fromStatusCode ?? null,
  toStatusCode: value.toStatusCode,
  transitionCode: value.transitionCode,
  reason: value.reason ?? null,
  changedBy: value.changedBy ?? null,
  changedWorkerId: value.changedWorkerId ?? null,
  changedAt: value.changedAt,
});
