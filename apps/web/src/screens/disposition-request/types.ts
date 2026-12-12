import type { components, paths } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { stageOf, type Stage } from './codes';
import { formatPlantDateTime } from '../../patterns/plant-time';

export type DispositionCandidate = components['schemas']['DispositionCandidate'];
export type Nonconformance = components['schemas']['Nonconformance'];
export type NonconformanceLot = components['schemas']['NonconformanceLot'];
export type NonconformanceCreate = components['schemas']['NonconformanceCreate'];
export type DispositionRequest = components['schemas']['DispositionRequest'];
export type DispositionDecision = components['schemas']['DispositionDecision'];
export type PageMeta = components['schemas']['PageMeta'];

export type CandidateListResponse =
  paths['/quality/disposition-candidates']['get']['responses']['200']['content']['application/json'];
export type NonconformanceListResponse =
  paths['/quality/nonconformances']['get']['responses']['200']['content']['application/json'];
export type DecisionListResponse =
  paths['/quality/disposition-decisions']['get']['responses']['200']['content']['application/json'];

const quantityFormat = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 6 });

const DATE_PATTERN = /^(\d{4}-\d{2}-\d{2})/;

export const formatQty = (value: number | null | undefined): string =>
  value === null || value === undefined || !Number.isFinite(value)
    ? messages.dispositionRequest.values.unknownQty
    : quantityFormat.format(value);

export const formatDateTime = (value: string): string => {
  return formatPlantDateTime(value) ?? value;
};

export const formatDate = (value: string | null | undefined): string => {
  if (value === null || value === undefined || value === '') {
    return messages.dispositionRequest.values.notAvailable;
  }
  const matched = DATE_PATTERN.exec(value);
  return matched === null ? value : (matched[1] ?? value);
};

export interface TargetRow {
  key: string;
  lotId: number | null;
  lotNo: string;
  itemId: number;
  itemText: string;
  quantity: number | null;
  qtyText: string;
  uomId: number;
  warehouseId: number | null;
  warehouseName: string | null;
  sourceCode: DispositionCandidate['sourceCode'];
  receiptNo: string | null;
  receivedAtText: string | null;
  partnerName: string | null;
  inspectionResultId: number | null;
  nonconformanceId: number | null;
  nonconformanceNo: string | null;
  stage: Stage | null;
  stageCodeText: string;
}

const itemTextOf = (code: string | null | undefined, name: string | null | undefined): string => {
  const parts = [code, name].filter((part): part is string => part !== null && part !== undefined);
  return parts.length === 0 ? messages.dispositionRequest.values.notAvailable : parts.join(' · ');
};

export const toCandidateRow = (candidate: DispositionCandidate): TargetRow => {
  const stage = stageOf(candidate.nonconformanceStatusCode);

  return {
    key: `lot:${String(candidate.lotId)}`,
    lotId: candidate.lotId,
    lotNo: candidate.lotNo,
    itemId: candidate.itemId,
    itemText: itemTextOf(candidate.itemCode, candidate.itemName),
    quantity: candidate.quantity,
    qtyText: formatQty(candidate.quantity),
    uomId: candidate.uomId,
    warehouseId: candidate.warehouseId,
    warehouseName: candidate.warehouseName ?? null,
    sourceCode: candidate.sourceCode,
    receiptNo: candidate.receiptNo ?? null,
    receivedAtText:
      candidate.receivedAt === null || candidate.receivedAt === undefined
        ? null
        : formatDate(candidate.receivedAt),
    partnerName: candidate.partnerName ?? null,
    inspectionResultId: candidate.inspectionResultId ?? null,
    nonconformanceId: candidate.nonconformanceId ?? null,
    nonconformanceNo: candidate.nonconformanceNo ?? null,
    stage,
    stageCodeText: candidate.nonconformanceStatusCode ?? '',
  };
};

export const toNonconformanceRow = (nonconformance: Nonconformance): TargetRow => {
  const [first] = nonconformance.lots;
  const single = nonconformance.lots.length === 1 ? first : undefined;
  const stage = stageOf(nonconformance.statusCode);

  return {
    key: `nc:${String(nonconformance.nonconformanceId)}`,
    lotId: single?.lotId ?? null,
    lotNo:
      single?.lotNo ??
      (nonconformance.lots.length === 0
        ? messages.dispositionRequest.values.notAvailable
        : messages.dispositionRequest.target.lotCount(nonconformance.lots.length)),
    itemId: nonconformance.itemId,
    itemText: messages.dispositionRequest.values.notAvailable,
    quantity: nonconformance.affectedQtyTotal,
    qtyText: formatQty(nonconformance.affectedQtyTotal),
    uomId: nonconformance.uomId,
    warehouseId: null,
    warehouseName: null,
    sourceCode: nonconformance.sourceCode,
    receiptNo: null,
    receivedAtText: null,
    partnerName: null,
    inspectionResultId: nonconformance.inspectionResultId ?? null,
    nonconformanceId: nonconformance.nonconformanceId,
    nonconformanceNo: nonconformance.nonconformanceNo,
    stage,
    stageCodeText: nonconformance.statusCode,
  };
};

export interface DecisionRow {
  dispositionDecisionId: number;
  dispositionTypeCode: DispositionDecision['dispositionTypeCode'];
  decisionQty: number;
  qtyText: string;
  uomId: number;
  reason: string;
  decidedByName: string | null;
  decidedAtText: string;
  hasApproval: boolean;
  followUpStatusCode: DispositionDecision['followUpStatusCode'];
}

export const toDecisionRow = (decision: DispositionDecision): DecisionRow => ({
  dispositionDecisionId: decision.dispositionDecisionId,
  dispositionTypeCode: decision.dispositionTypeCode,
  decisionQty: decision.decisionQty,
  qtyText: formatQty(decision.decisionQty),
  uomId: decision.uomId,
  reason: decision.reason,
  decidedByName:
    decision.decidedByName === undefined || decision.decidedByName === ''
      ? null
      : decision.decidedByName,
  decidedAtText: formatDateTime(decision.decidedAt),
  hasApproval: decision.approvalRequestId !== null && decision.approvalRequestId !== undefined,
  followUpStatusCode: decision.followUpStatusCode,
});
