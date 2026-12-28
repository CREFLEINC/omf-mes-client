import type { ApiError, components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import type { DefectRowDraft } from '../../patterns/defect-reason-rows';
import { toDefectInputs } from '../../patterns/defect-reason-rows';
import { LOT_TARGET } from '../oqc-inspection/lot-oqc-save';
import {
  EMPTY_MEASUREMENT_DRAFT,
  type InspectionMeasurementInput,
  type MeasurementDrafts,
} from '../pqc-inspection/measurement-draft';
import type { MeasurementRow } from '../pqc-inspection/measurement-rows';

export type LotOqcLookup = components['schemas']['LotOqcLookup'];
export type LotOqcInspectionCreate = components['schemas']['LotOqcInspectionCreate'];
export type LotOqcInspectionResult = components['schemas']['LotOqcInspectionResult'];
export type RemovalInput = Required<Pick<LotOqcInspectionCreate, 'removedQty' | 'businessDate'>> &
  Pick<LotOqcInspectionCreate, 'removalLocationId' | 'refills'>;
export type LotOqcJudgmentCode = LotOqcInspectionCreate['overallJudgmentCode'];
export type LotOqcJudgment = components['schemas']['LotOqcJudgment'];
export type LotOqcCancelResult = components['schemas']['LotOqcCancelResult'];
export type LotOqcCancelBlockedCode = NonNullable<LotOqcJudgment['cancelBlockedCode']>;
export type LotOqcBlockedCode = NonNullable<LotOqcLookup['blockedCode']>;

const t = messages.popLotOqc;

export const LOT_OQC_JUDGMENTS: readonly LotOqcJudgmentCode[] = ['ACCEPTED', 'REJECTED', 'HELD'];

const BLOCKED_CODES: readonly LotOqcBlockedCode[] = [
  'NOT_PRODUCTION_LOT',
  'LOT_ALREADY_PICKED',
  'LOT_DEFECTIVE',
  'REWORK_NOT_DONE',
  'LOT_ON_HOLD',
  'PQC_PENDING',
  'NO_STOCK',
  'PLAN_NOT_FOUND',
];

export const REINSPECTION_REASON_REQUIRED = 'REINSPECTION_REASON_REQUIRED';

export const isBlockedCode = (code: string | null | undefined): code is LotOqcBlockedCode =>
  BLOCKED_CODES.includes(code as LotOqcBlockedCode);

export const blockedTextOf = (code: string): { title: string; detail: string } =>
  isBlockedCode(code) ? t.blocked[code] : t.blocked.other;

const CANCEL_BLOCKED_CODES: readonly LotOqcCancelBlockedCode[] = [
  'ALREADY_CANCELLED',
  'NOT_POP_RESULT',
  'NOT_LAST_JUDGMENT',
  'LOT_SPLIT',
  'REFILL_GIVEN',
  'LOT_ALREADY_PICKED',
  'DISPOSITION_STARTED',
  'LOT_STATUS_CHANGED',
  'STOCK_MOVED',
];

export const cancelBlockedCodeOfError = (error: ApiError | null): LotOqcCancelBlockedCode | null =>
  CANCEL_BLOCKED_CODES.find((code) => errorCodesOf(error).includes(code)) ?? null;

export const cancelBlockedTextOf = (
  code: LotOqcCancelBlockedCode,
  judgment: LotOqcJudgment | null,
): string => {
  const givenTo = judgment?.givenTo ?? [];

  return code === 'REFILL_GIVEN' && givenTo.length > 0
    ? `${t.cancel.blocked[code]} ${t.cancel.givenTo(givenTo.map((lot) => lot.lotNo).join(', '))}`
    : t.cancel.blocked[code];
};

// 이 칸을 주지 않는 옛 서버는 removedQty 를 무시하고 판정만 저장한다
export const canRemoveDefects = (lookup: LotOqcLookup | null): boolean =>
  lookup?.removalLocations !== undefined;

export const takesDefects = (
  lookup: LotOqcLookup | null,
  judgment: LotOqcJudgmentCode | null,
): boolean => judgment === 'REJECTED' || canRemoveDefects(lookup);

export const needsReinspectionReason = (lookup: LotOqcLookup | null): boolean => {
  const last = lookup?.lastJudgment?.judgmentCode;
  return last === 'HELD' || last === 'REJECTED';
};

export const judgmentCodeOf = (code: string): LotOqcJudgmentCode =>
  LOT_OQC_JUDGMENTS.find((each) => each === code) ?? 'ACCEPTED';

export const needsConfirm = (judgment: LotOqcJudgmentCode | null): boolean =>
  judgment === 'REJECTED' || judgment === 'HELD';

export const errorCodesOf = (error: ApiError | null): string[] => {
  if (error === null) return [];
  if (error.kind === 'validation' || error.kind === 'stateLocked') {
    return error.errors.flatMap((item) => (item.code === undefined ? [] : [item.code]));
  }
  if (error.kind === 'conflict' || error.kind === 'http') {
    return error.code === undefined ? [] : [error.code];
  }
  return [];
};

export const conflictingLotIdOf = (error: ApiError | null): number | null =>
  error?.kind === 'conflict' || error?.kind === 'http' ? (error.conflictingLotId ?? null) : null;

export const blockedCodeOfError = (error: ApiError | null): LotOqcBlockedCode | null =>
  conflictingLotIdOf(error) === null ? (errorCodesOf(error).find(isBlockedCode) ?? null) : null;

export const missingRequiredCount = (
  rows: readonly MeasurementRow[],
  drafts: MeasurementDrafts,
): number =>
  rows.filter((row) => row.required && (drafts[row.key] ?? EMPTY_MEASUREMENT_DRAFT).judgment === '')
    .length;

export interface LotOqcDraft {
  judgment: LotOqcJudgmentCode;
  reasonCode: string | null;
  defectRows: readonly DefectRowDraft[];
  measurements: InspectionMeasurementInput[] | undefined;
  inspectedAt: string;
  removal: RemovalInput | null;
  changeReason?: string;
}

export const toLotOqcBody = (lookup: LotOqcLookup, draft: LotOqcDraft): LotOqcInspectionCreate => {
  const defects = takesDefects(lookup, draft.judgment) ? toDefectInputs(draft.defectRows) : [];
  return {
    lotId: lookup.lotId,
    overallJudgmentCode: draft.judgment,
    inspectedAt: draft.inspectedAt,
    ...(needsReinspectionReason(lookup) && draft.reasonCode !== null
      ? { reinspectionReasonCode: draft.reasonCode }
      : {}),
    ...(draft.measurements === undefined || draft.measurements.length === 0
      ? {}
      : { measurements: draft.measurements }),
    ...(defects.length === 0 ? {} : { defects }),
    ...(draft.judgment !== 'ACCEPTED' || draft.removal === null ? {} : draft.removal),
    ...(draft.changeReason === undefined ? {} : { judgmentChangeReason: draft.changeReason }),
  };
};

/** 생산 LOT 의뢰면 그 LOT 번호 — 이 의뢰는 LOT 판정으로만 저장된다. 아니면 null. */
export const lotNoOfRequest = (
  request: { targetTypeCode: string; lotNo?: string | null } | undefined,
): string | null => (request?.targetTypeCode === LOT_TARGET ? (request.lotNo ?? null) : null);

export interface LotOqcCancelTarget {
  inspectionResultId: number;
  lotNo: string;
  itemCode: string;
  itemName: string;
  uomCode: string;
  judgment: LotOqcJudgmentCode;
  removedQty: number;
  defectLotNo: string | null;
  isDefectPooled: boolean;
  workOrderNo: string | null;
  refills: readonly { lotNo: string; qty: number }[];
}

export const cancelTargetOf = (
  lookup: LotOqcLookup,
  judged: Pick<LotOqcJudgment, 'inspectionResultId' | 'judgmentCode' | 'defectLot' | 'refills'>,
): LotOqcCancelTarget => ({
  inspectionResultId: judged.inspectionResultId,
  lotNo: lookup.lotNo,
  itemCode: lookup.itemCode,
  itemName: lookup.itemName,
  uomCode: lookup.uomCode,
  judgment: judged.judgmentCode,
  removedQty: judged.defectLot?.qty ?? 0,
  defectLotNo: judged.defectLot?.lotNo ?? null,
  isDefectPooled: (judged.defectLot?.totalQty ?? 0) > (judged.defectLot?.qty ?? 0),
  workOrderNo: lookup.workOrderNo ?? null,
  refills: (judged.refills ?? []).map((refill) => ({ lotNo: refill.sourceLotNo, qty: refill.qty })),
});

export interface PickedRequest {
  inspectionRequestId: number;
  inspectionRequestNo: string;
  statusCode: string;
}

export const requestToOpen = (requests: readonly PickedRequest[]): PickedRequest | null =>
  requests.find((request) => request.statusCode !== 'COMPLETED') ?? requests[0] ?? null;
