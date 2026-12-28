import type { components, FourMChangeForward } from '@omf-mes/api-client';

type Lot = components['schemas']['Lot'];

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
  inboundLotId: number | null;
  inboundLotNo: string | null;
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
  completedAt: string | null;
  completionVarianceReasonCode: string | null;
  expiryDate: string | null;
  sourceTypeCode: string;
  sourceId: number;
  fourMChange: FourMChangeForward | null;
  split: LotSplitView | null;
  splitChildCount: number;
  productSplit: ProductLotSplitView | null;
  wip: LotWipView | null;
}

export interface LotWipView {
  operation: NonNullable<Lot['producedOperation']> | null;
  producedQty: number | null;
  remainingQty: number | null;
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
  completedAt: lot.completedAt ?? null,
  completionVarianceReasonCode: lot.completionVarianceReasonCode ?? null,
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
  releaseReasonCode: string | null;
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
  releaseReasonCode: value.releaseReasonCode ?? null,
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
  releaseReasonCode: string | null;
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
  releaseReasonCode: value.releaseReasonCode ?? null,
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
