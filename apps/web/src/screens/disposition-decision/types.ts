import type {
  components,
  NonconformanceForward005,
  NonconformanceIqcResultRefForward005,
  NonconformanceLotForward005,
  paths,
} from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { masterName } from '../../patterns/master-name';
import { formatPlantDateTime } from '../../patterns/plant-time';
import {
  INTERPLANT_RETURN,
  nonconformanceOriginOf,
  returnPlanLabel,
  type NonconformanceOrigin,
} from './disposition-codes';

export type Nonconformance = NonconformanceForward005;
export type NonconformanceLot = NonconformanceLotForward005;
export type IqcResultRef = NonconformanceIqcResultRefForward005;
export type DispositionDecision = components['schemas']['DispositionDecision'];
export type PageMeta = components['schemas']['PageMeta'];
export type DispositionRemainingSummary = components['schemas']['DispositionRemainingSummary'];

export interface NonconformanceListResponse {
  items: Nonconformance[];
  page: PageMeta;
}

export type DispositionDecisionListResponse =
  paths['/quality/nonconformances/{nonconformanceId}/disposition-decisions']['get']['responses']['200']['content']['application/json'];

const quantityFormat = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 6 });

const DATE_PATTERN = /^(\d{4}-\d{2}-\d{2})/;

export const formatQty = (value: number | undefined): string =>
  value === undefined || !Number.isFinite(value)
    ? messages.dispositionDecision.values.unknownQty
    : quantityFormat.format(value);

export const formatDateTime = (value: string): string => {
  return formatPlantDateTime(value) ?? value;
};

export const formatDate = (value: string): string => {
  const matched = DATE_PATTERN.exec(value);
  return matched === null ? value : (matched[1] ?? value);
};

export interface NonconformanceRow {
  nonconformanceId: number;
  nonconformanceNo: string;
  itemId: number;
  severityCode: string;
  statusCode: string;
  openedAt: string;
  openedAtText: string;
  affectedQtyText: string;
  uomId: number;
  dispositionProgressCode: Nonconformance['dispositionProgressCode'];
}

export const sourceTextOf = (nonconformance: Nonconformance): string => {
  const t = messages.dispositionDecision.inboundLot;
  const origin = nonconformanceOriginOf(nonconformance);
  const base =
    origin === 'interplantReturned'
      ? t.source.INTERPLANT_RETURNED
      : origin === 'transferArrival'
        ? t.source.TRANSFER_ARRIVAL
        : nonconformance.inboundLotNo != null
          ? t.source.IQC
          : nonconformance.sourceCode === 'RETURN'
            ? t.source.RETURN
            : t.source.PRODUCT;
  const from = nonconformance.sortedFromNonconformanceNo;
  return from == null || from === '' ? base : `${base}${t.sortedFromTail(from.slice(-4))}`;
};

export const toNonconformanceRow = (nonconformance: Nonconformance): NonconformanceRow => ({
  nonconformanceId: nonconformance.nonconformanceId,
  nonconformanceNo: nonconformance.nonconformanceNo,
  itemId: nonconformance.itemId,
  severityCode: nonconformance.severityCode,
  statusCode: nonconformance.statusCode,
  openedAt: nonconformance.openedAt,
  openedAtText: formatDateTime(nonconformance.openedAt),
  affectedQtyText: formatQty(nonconformance.affectedQtyTotal),
  uomId: nonconformance.uomId,
  dispositionProgressCode: nonconformance.dispositionProgressCode,
});

export const dispositionProgressLabel = (
  code: Nonconformance['dispositionProgressCode'],
): string => {
  const t = messages.dispositionDecision.values.dispositionProgress;

  switch (code) {
    case 'NOT_STARTED':
      return t.NOT_STARTED;
    case 'PARTIAL':
      return t.PARTIAL;
    case 'COMPLETED':
      return t.COMPLETED;
  }
};

export interface NonconformanceLotRow {
  nonconformanceLotId: number;
  lotId: number;
  lotNoText: string;
  affectedQtyText: string;
  uomId: number;
  qualityStatusText: string;
  qualityStatusCode: string;
  affectedQty?: number;
  matchedResults?: IqcResultRef[];
  rejectedResultCount?: number;
}

export const toLotRow = (lot: NonconformanceLot): NonconformanceLotRow => ({
  nonconformanceLotId: lot.nonconformanceLotId,
  lotId: lot.lotId,
  lotNoText: lot.lotNo ?? messages.common.reference.empty,
  affectedQtyText: formatQty(lot.affectedQty),
  uomId: lot.uomId,
  qualityStatusText: `${lot.qualityStatusBeforeCode} → ${lot.qualityStatusAfterCode}`,
  qualityStatusCode: lot.qualityStatusAfterCode,
  affectedQty: lot.affectedQty,
  ...(lot.matchedResults === undefined || lot.matchedResults === null
    ? {}
    : { matchedResults: lot.matchedResults }),
  ...(lot.rejectedResultCount === undefined || lot.rejectedResultCount === null
    ? {}
    : { rejectedResultCount: lot.rejectedResultCount }),
});

export interface DecisionRow {
  dispositionDecisionId: number;
  dispositionTypeCode: string;
  decisionQtyText: string;
  uomId: number;
  reason: string;
  decidedAtText: string;
  decidedBy: number;
  isInterplantReturn: boolean;
  returnPlanText: string | null;
  replacedQtyText: string | null;
}

export const toDecisionRow = (decision: DispositionDecision): DecisionRow => ({
  dispositionDecisionId: decision.dispositionDecisionId,
  dispositionTypeCode: decision.dispositionTypeCode,
  decisionQtyText: formatQty(decision.decisionQty),
  uomId: decision.uomId,
  reason: decision.reason,
  decidedAtText: formatDateTime(decision.decidedAt),
  decidedBy: decision.decidedBy,
  isInterplantReturn: decision.returnMethodCode === INTERPLANT_RETURN,
  returnPlanText: returnPlanLabel(decision.returnPlanCode),
  replacedQtyText:
    decision.returnPlanCode == null && (decision.replacedQty ?? 0) === 0
      ? null
      : formatQty(decision.replacedQty ?? 0),
});

export interface RemovedFromRow {
  inspectionResultId: number;
  lotId: number;
  lotNo: string;
  qtyText: string;
  defectsText: string;
  inspectedAtText: string;
}

const toRemovedFromRow = (
  removed: components['schemas']['NonconformanceRemovedFrom'],
): RemovedFromRow => ({
  inspectionResultId: removed.inspectionResultId,
  lotId: removed.lotId,
  lotNo: removed.lotNo,
  qtyText: formatQty(removed.qty),
  defectsText:
    removed.defects.length === 0
      ? messages.common.reference.empty
      : removed.defects
          .map(
            (defect) => `${masterName(defect, defect.defectName)} ${formatQty(defect.defectQty)}`,
          )
          .join(', '),
  inspectedAtText: formatDateTime(removed.inspectedAt),
});

export const removedLotCountOf = (rows: readonly RemovedFromRow[]): number =>
  new Set(rows.map((row) => row.lotId)).size;

export interface NonconformanceDetailView {
  nonconformanceNo: string;
  itemId: number;
  severityCode: string;
  statusCode: string;
  openedAtText: string;
  description: string;
  affectedQtyText: string;
  lots: NonconformanceLotRow[];
  inboundLotNo?: string | null;
  inspectionRequestNo?: string | null;
  supplierName?: string | null;
  sortedFrom?: { nonconformanceId: number; nonconformanceNo: string } | null;
  origin: NonconformanceOrigin;
  returnStockTransferNo?: string | null;
  returnedFromNonconformanceNo?: string | null;
  unmatchedResults?: IqcResultRef[];
  removedFrom?: RemovedFromRow[];
}

export const toDetailView = (nonconformance: Nonconformance): NonconformanceDetailView => ({
  nonconformanceNo: nonconformance.nonconformanceNo,
  itemId: nonconformance.itemId,
  severityCode: nonconformance.severityCode,
  statusCode: nonconformance.statusCode,
  openedAtText: formatDateTime(nonconformance.openedAt),
  description:
    nonconformance.description.trim() === ''
      ? messages.dispositionDecision.detail.emptyDescription
      : nonconformance.description,
  affectedQtyText: formatQty(nonconformance.affectedQtyTotal),
  lots: (nonconformance.lots ?? []).map(toLotRow),
  inboundLotNo: nonconformance.inboundLotNo ?? null,
  inspectionRequestNo: nonconformance.inspectionRequestNo ?? null,
  supplierName: nonconformance.supplierName ?? null,
  sortedFrom:
    nonconformance.sortedFromNonconformanceId === undefined ||
    nonconformance.sortedFromNonconformanceId === null
      ? null
      : {
          nonconformanceId: nonconformance.sortedFromNonconformanceId,
          nonconformanceNo:
            nonconformance.sortedFromNonconformanceNo ??
            String(nonconformance.sortedFromNonconformanceId),
        },
  origin: nonconformanceOriginOf(nonconformance),
  returnStockTransferNo: nonconformance.returnStockTransferNo ?? null,
  returnedFromNonconformanceNo: nonconformance.returnedFromNonconformanceNo ?? null,
  unmatchedResults: nonconformance.unmatchedResults ?? [],
  removedFrom: (nonconformance.removedFrom ?? []).map(toRemovedFromRow),
});

export const decisionUomIdOf = (lots: NonconformanceLot[] | undefined): number | undefined => {
  const first = lots?.[0];
  if (first === undefined) return undefined;

  return lots?.every((lot) => lot.uomId === first.uomId) === true ? first.uomId : undefined;
};
