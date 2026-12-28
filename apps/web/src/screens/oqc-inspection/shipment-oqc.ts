import type {
  ApiError,
  components,
  InspectionLotForward,
  InspectionResultSummaryForward,
} from '@omf-mes/api-client';

import { lotJudgmentsOf } from '../parts-iqc-inspection/lot-judgment';

type InspectionResultCreate = components['schemas']['InspectionResultCreate'];
type InspectionResultUpdate = components['schemas']['InspectionResultUpdate'];
type SerialInput = components['schemas']['InspectionSerialJudgmentInput'];
type MeasurementInput = components['schemas']['InspectionMeasurementInput'];
type LotJudgmentSummary = NonNullable<
  components['schemas']['InspectionRequest']['lotJudgmentSummary']
>;

export const OPEN_STATUSES: readonly string[] = ['REQUESTED', 'IN_PROGRESS'];

export const isShipmentOqc = (request: {
  targetTypeCode: string;
  lotId?: number | null;
}): boolean => request.targetTypeCode === 'SHIPMENT_REQUEST' && (request.lotId ?? null) === null;

export type PickedLotJudgment = 'ACCEPTED' | 'REJECTED' | 'HELD' | 'NOT_INSPECTED' | 'SKIPPED';

export interface PickedLotView {
  lot: InspectionLotForward;
  judgmentCode: PickedLotJudgment;
  appliedSeqNo: number | null;
  acceptedByLotOqc: boolean;
}

const LOT_OQC_SOURCE = 'LOT';

const toJudgment = (code: string | null): PickedLotJudgment =>
  code === 'ACCEPTED' || code === 'REJECTED' || code === 'HELD' ? code : 'NOT_INSPECTED';

export const pickedLotViewsOf = (request: {
  statusCode: string;
  lots?: readonly InspectionLotForward[];
  results?: readonly InspectionResultSummaryForward[];
  lotJudgments?: components['schemas']['InspectionRequestLotJudgment'][];
}): { active: PickedLotView[]; replaced: InspectionLotForward[] } => {
  const lots = request.lots ?? [];
  const judgments = lotJudgmentsOf(request);
  const skipped = request.statusCode === 'SKIPPED';

  return {
    active: lots
      .filter((lot) => lot.pickStatusCode !== 'REPLACED')
      .map((lot) => {
        const judgment = judgments.find((each) => each.lotId === lot.lotId) ?? null;
        if (judgment !== null && judgment.sourceCode === LOT_OQC_SOURCE) {
          return {
            lot,
            judgmentCode: toJudgment(judgment.judgmentCode),
            appliedSeqNo: null,
            acceptedByLotOqc: true,
          };
        }
        if (judgment === null || judgment.resultSeqNo === null) {
          return {
            lot,
            judgmentCode: skipped ? 'SKIPPED' : 'NOT_INSPECTED',
            appliedSeqNo: null,
            acceptedByLotOqc: false,
          };
        }
        return {
          lot,
          judgmentCode: toJudgment(judgment.judgmentCode),
          appliedSeqNo: judgment.resultSeqNo,
          acceptedByLotOqc: false,
        };
      }),
    replaced: lots.filter((lot) => lot.pickStatusCode === 'REPLACED'),
  };
};

export const defaultMatchOf = (views: readonly PickedLotView[]): number[] =>
  views.filter((view) => view.judgmentCode === 'NOT_INSPECTED').map((view) => view.lot.lotId);

export type LotOverview =
  | { kind: 'skipped' }
  | { kind: 'none' }
  | { kind: 'rejected'; count: number }
  | { kind: 'held'; count: number }
  | { kind: 'notInspected'; count: number }
  | { kind: 'allAccepted' };

const overviewOfCounts = (
  statusCode: string,
  picked: number,
  summary: LotJudgmentSummary,
): LotOverview => {
  if (statusCode === 'SKIPPED') return { kind: 'skipped' };
  if (picked === 0) return { kind: 'none' };
  if (summary.rejected > 0) return { kind: 'rejected', count: summary.rejected };
  if (summary.held > 0) return { kind: 'held', count: summary.held };
  if (summary.notInspected > 0) return { kind: 'notInspected', count: summary.notInspected };
  return { kind: 'allAccepted' };
};

export const lotOverviewOf = (row: {
  statusCode: string;
  pickedLotCount?: number;
  lotJudgmentSummary?: LotJudgmentSummary;
}): LotOverview | null => {
  if (row.statusCode === 'SKIPPED' && row.pickedLotCount !== undefined) return { kind: 'skipped' };
  if (row.lotJudgmentSummary === undefined) return null;
  return overviewOfCounts(row.statusCode, row.pickedLotCount ?? 0, row.lotJudgmentSummary);
};

export const overviewOfViews = (
  statusCode: string,
  views: readonly PickedLotView[],
): LotOverview => {
  const count = (code: PickedLotJudgment) =>
    views.filter((view) => view.judgmentCode === code).length;

  return overviewOfCounts(statusCode, views.length, {
    notInspected: count('NOT_INSPECTED'),
    accepted: count('ACCEPTED'),
    rejected: count('REJECTED'),
    held: count('HELD'),
  });
};

export const overviewStatus = (overview: LotOverview): 'error' | 'warning' | 'success' | 'idle' =>
  overview.kind === 'rejected'
    ? 'error'
    : overview.kind === 'held' || overview.kind === 'skipped'
      ? 'warning'
      : overview.kind === 'allAccepted'
        ? 'success'
        : 'idle';

export const lotJudgmentStatus = (
  code: PickedLotJudgment,
): 'error' | 'warning' | 'success' | 'idle' =>
  code === 'REJECTED'
    ? 'error'
    : code === 'HELD' || code === 'SKIPPED'
      ? 'warning'
      : code === 'ACCEPTED'
        ? 'success'
        : 'idle';

export const isJudgedOpen = (row: {
  statusCode: string;
  pickedLotCount?: number;
  lotJudgmentSummary?: LotJudgmentSummary;
}): boolean =>
  OPEN_STATUSES.includes(row.statusCode) &&
  (row.pickedLotCount ?? 0) > 0 &&
  row.lotJudgmentSummary !== undefined &&
  row.lotJudgmentSummary.notInspected === 0;

export interface ShipmentResultInput {
  judgmentCode: string;
  matchedLotIds: readonly number[];
  reinspectionReasonCode: string | null;
  measurements?: readonly MeasurementInput[];
  defects?: readonly { defectCodeId: number; defectQty: number; defectDescription?: string }[];
  judgmentChangeReason?: string;
  /** 수정 본문에는 사유 칸이 없어 비고로 싣는다. */
  remarks?: string;
}

export const toShipmentResultBody = (
  input: ShipmentResultInput & {
    inspectionRequestId: number;
    uomId: number;
    inspectedAt: string;
    serials: readonly SerialInput[];
  },
): InspectionResultCreate => ({
  inspectionRequestId: input.inspectionRequestId,
  inspectedQty: 0,
  acceptedQty: 0,
  rejectedQty: 0,
  heldQty: 0,
  uomId: input.uomId,
  overallJudgmentCode: input.judgmentCode,
  inspectedAt: input.inspectedAt,
  statusCode: 'DRAFT',
  matchedLotIds: [...input.matchedLotIds],
  ...(input.reinspectionReasonCode === null
    ? {}
    : { reinspectionReasonCode: input.reinspectionReasonCode }),
  ...(input.serials.length === 0 ? {} : { serials: [...input.serials] }),
  ...(input.measurements === undefined || input.measurements.length === 0
    ? {}
    : { measurements: [...input.measurements] }),
  ...(input.defects === undefined || input.defects.length === 0
    ? {}
    : { defects: [...input.defects] }),
  ...(input.judgmentChangeReason === undefined
    ? {}
    : { judgmentChangeReason: input.judgmentChangeReason }),
});

export const toShipmentResultUpdateBody = (
  input: ShipmentResultInput & { inspectedAt: string },
): InspectionResultUpdate => ({
  overallJudgmentCode: input.judgmentCode,
  inspectedAt: input.inspectedAt,
  matchedLotIds: [...input.matchedLotIds],
  ...(input.reinspectionReasonCode === null
    ? {}
    : { reinspectionReasonCode: input.reinspectionReasonCode }),
  ...(input.measurements === undefined ? {} : { measurements: [...input.measurements] }),
  ...(input.defects === undefined ? {} : { defects: [...input.defects] }),
  ...(input.remarks === undefined ? {} : { remarks: input.remarks }),
});

export type ShipmentRuleCode =
  'MATCHED_LOT_REQUIRED' | 'REINSPECTION_REASON_REQUIRED' | 'CONFIRMED_BY_SHIPMENT_COMPLETION';

export const ruleCodeOf = (error: ApiError | null): ShipmentRuleCode | null => {
  if (error === null) return null;
  const codes: (string | undefined)[] =
    error.kind === 'validation'
      ? error.errors.map((item) => item.code)
      : 'code' in error
        ? [error.code as string | undefined]
        : [];
  const known: ShipmentRuleCode[] = [
    'MATCHED_LOT_REQUIRED',
    'REINSPECTION_REASON_REQUIRED',
    'CONFIRMED_BY_SHIPMENT_COMPLETION',
  ];
  return known.find((code) => codes.includes(code)) ?? null;
};
