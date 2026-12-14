import {
  isInboundLotInspection,
  type components,
  type FourMChangeForward,
  type InspectionAqlPlanForward,
} from '@omf-mes/api-client';
import { formatPlantDateTime } from '../../patterns/plant-time';

type InspectionRequestForward = components['schemas']['InspectionRequest'];
type SkipBasisCode = NonNullable<components['schemas']['InspectionRequest']['skipBasisCode']>;

type InspectionRequest = components['schemas']['InspectionRequest'];

export type InspectionRequestResponse = InspectionRequest;
export type InspectionResultResponse = components['schemas']['InspectionResult'];
export type PageMetaResponse = components['schemas']['PageMeta'];

export interface InspectionQueueRow {
  inspectionRequestId: number;
  inspectionRequestNo: string;
  inspectionTypeCode: string;
  statusCode: string;
  lotId: number | null;
  itemId: number;
  targetQty: number;
  requestedAt: string;
  isFourMChange: boolean;
  skipBasisCode: SkipBasisCode | null;
  uomId: number;
  inbound: InspectionQueueInbound | null;
  served?: ServedNames | null;
  targetTypeCode?: string;
}

export interface ServedNames {
  item: { code: string; name: string; nameKo: string | null; nameVi: string | null };
  lotNo: string | null;
  supplierName: string | null;
}

const servedOf = (item: InspectionRequestResponse): ServedNames | null =>
  item.itemCode === undefined ||
  item.itemName === undefined ||
  item.lotNo === undefined ||
  item.supplierId === undefined
    ? null
    : {
        item: {
          code: item.itemCode,
          name: item.itemName,
          nameKo: item.itemNameKo ?? null,
          nameVi: item.itemNameVi ?? null,
        },
        lotNo: item.lotNo,
        supplierName: item.supplierName ?? null,
      };

export interface InspectionQueueInbound {
  inboundLotId: number | null;
  inboundLotNo: string | null;
  lotCount: number | null;
  overallJudgmentCode: string | null;
  confirmedAt: string | null;
  previewJudgmentCode: string | null;
  splitFromInboundLotNo: string | null;
  receivedAt: string | null;
  supplierName: string | null;
}

export interface InspectionQueueResult {
  rows: InspectionQueueRow[];
  page: PageMetaResponse;
}

export const toInspectionQueueRow = (item: InspectionRequestResponse): InspectionQueueRow => ({
  inspectionRequestId: item.inspectionRequestId,
  inspectionRequestNo: item.inspectionRequestNo,
  inspectionTypeCode: item.inspectionTypeCode,
  statusCode: item.statusCode,
  lotId: item.lotId ?? null,
  itemId: item.itemId,
  targetQty: item.targetQty,
  requestedAt: item.requestedAt,
  isFourMChange: item.fourMChange !== undefined,
  skipBasisCode: item.skipBasisCode ?? null,
  uomId: item.uomId,
  targetTypeCode: item.targetTypeCode,
  inbound: isInboundLotInspection(item)
    ? {
        inboundLotId: item.inboundLotId ?? null,
        inboundLotNo: item.inboundLotNo ?? null,
        lotCount: item.lotCount ?? null,
        overallJudgmentCode: item.overallJudgmentCode ?? null,
        confirmedAt: item.confirmedAt ?? null,
        previewJudgmentCode: item.previewJudgmentCode ?? null,
        splitFromInboundLotNo: item.splitFromInboundLotNo ?? null,
        receivedAt: item.receivedAt ?? null,
        supplierName: item.supplierName ?? null,
      }
    : null,
  served: servedOf(item),
});

export const toInspectionQueueResult = (response: {
  items: InspectionRequestResponse[];
  page: PageMetaResponse;
}): InspectionQueueResult => ({
  rows: response.items.map(toInspectionQueueRow),
  page: response.page,
});

export const formatDateTime = (value: string): string => {
  return formatPlantDateTime(value) ?? value;
};

export interface InspectionRequestDetail {
  inspectionRequestId: number;
  inspectionRequestNo: string;
  inspectionTypeCode: string;
  inspectionPlanVersionId: number | null;
  lotId: number | null;
  itemId: number;
  targetQty: number;
  uomId: number;
  statusCode: string;
  requestedAt: string;
  fourMChange: FourMChangeForward | null;
  skipBasisCode: SkipBasisCode | null;
  targetTypeCode: string;
  aqlPlan: InspectionAqlPlanForward | null;
  nonconformanceId: number | null;
}

export const toInspectionRequestDetail = (
  item: InspectionRequestResponse & { aqlPlan?: InspectionAqlPlanForward },
): InspectionRequestDetail => ({
  inspectionRequestId: item.inspectionRequestId,
  inspectionRequestNo: item.inspectionRequestNo,
  inspectionTypeCode: item.inspectionTypeCode,
  inspectionPlanVersionId: item.inspectionPlanVersionId ?? null,
  lotId: item.lotId ?? null,
  itemId: item.itemId,
  targetQty: item.targetQty,
  uomId: item.uomId,
  statusCode: item.statusCode,
  requestedAt: item.requestedAt,
  fourMChange: item.fourMChange ?? null,
  skipBasisCode: item.skipBasisCode ?? null,
  targetTypeCode: item.targetTypeCode,
  aqlPlan: item.aqlPlan ?? null,
  nonconformanceId: item.nonconformanceId ?? null,
});

export interface InspectionResultRound {
  inspectionResultId: number;
  inspectionRound: number;
  inspectedQty: number;
  acceptedQty: number;
  rejectedQty: number;
  heldQty: number;
  overallJudgmentCode: string;
  statusCode: string;
  confirmedAt: string | null;
  previousResultId: number | null;
  remarks: string;
  inspectedAt: string;
  versionNo: number;
  defects: { defectCodeId: number; defectQty: number; defectDescription?: string | null }[];
}

export const toInspectionResultRound = (item: InspectionResultResponse): InspectionResultRound => ({
  inspectionResultId: item.inspectionResultId,
  inspectionRound: item.inspectionRound,
  inspectedQty: item.inspectedQty,
  acceptedQty: item.acceptedQty,
  rejectedQty: item.rejectedQty,
  heldQty: item.heldQty,
  overallJudgmentCode: item.overallJudgmentCode ?? '',
  statusCode: item.statusCode,
  confirmedAt: item.confirmedAt ?? null,
  previousResultId: item.previousResultId ?? null,
  remarks: item.remarks ?? '',
  inspectedAt: item.inspectedAt,
  versionNo: item.versionNo ?? 0,
  defects: (item.defects ?? []).map((defect) => ({
    defectCodeId: defect.defectCodeId,
    defectQty: defect.defectQty,
    defectDescription: defect.defectDescription ?? null,
  })),
});

export const previousRounds = (rounds: InspectionResultRound[]): InspectionResultRound[] => {
  const latest = latestRound(rounds);

  return rounds
    .filter((round) => round.inspectionResultId !== latest?.inspectionResultId)
    .slice()
    .sort((left, right) => right.inspectionRound - left.inspectionRound);
};

export const latestRound = (rounds: InspectionResultRound[]): InspectionResultRound | null =>
  rounds.reduce<InspectionResultRound | null>(
    (latest, round) =>
      latest === null || round.inspectionRound > latest.inspectionRound ? round : latest,
    null,
  );
