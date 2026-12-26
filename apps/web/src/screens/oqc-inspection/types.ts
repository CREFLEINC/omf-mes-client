import type { components } from '@omf-mes/api-client';
import { formatPlantDateTime } from '../../patterns/plant-time';

type InspectionRequestForward = components['schemas']['InspectionRequest'];
type SkipBasisCode = NonNullable<components['schemas']['InspectionRequest']['skipBasisCode']>;

export type InspectionRequestResponse = InspectionRequestForward;
export type InspectionResultResponse = components['schemas']['InspectionResult'];
export type PageMetaResponse = components['schemas']['PageMeta'];

export interface InspectionQueueRow {
  inspectionRequestId: number;
  inspectionRequestNo: string;
  targetId: number;
  targetTypeCode: string;
  itemId: number;
  targetQty: number;
  uomId: number;
  statusCode: string;
  skipBasisCode: SkipBasisCode | null;
  requestedAt: string;
  shipmentRequestNo?: string;
  pickedLotCount?: number;
  lotJudgmentSummary?: InspectionRequestForward['lotJudgmentSummary'];
  itemCode?: string;
  itemName?: string;
  itemSpec?: string | null;
  uomCode?: string;
  pickedQty?: number;
  lotId?: number | null;
  lotNo?: string | null;
  workOrderId?: number | null;
  lotOqcJudgmentCode?: string;
}

export interface InspectionQueueResult {
  rows: InspectionQueueRow[];
  page: PageMetaResponse;
}

export const toInspectionQueueRow = (item: InspectionRequestResponse): InspectionQueueRow => ({
  inspectionRequestId: item.inspectionRequestId,
  inspectionRequestNo: item.inspectionRequestNo,
  targetId: item.targetId,
  targetTypeCode: item.targetTypeCode,
  itemId: item.itemId,
  targetQty: item.targetQty,
  uomId: item.uomId,
  statusCode: item.statusCode,
  skipBasisCode: item.skipBasisCode ?? null,
  requestedAt: item.requestedAt,
  ...(item.shipmentRequestNo === undefined ? {} : { shipmentRequestNo: item.shipmentRequestNo }),
  ...(item.pickedLotCount === undefined ? {} : { pickedLotCount: item.pickedLotCount }),
  ...(item.lotJudgmentSummary === undefined ? {} : { lotJudgmentSummary: item.lotJudgmentSummary }),
  ...(item.itemCode === undefined ? {} : { itemCode: item.itemCode }),
  ...(item.itemName === undefined ? {} : { itemName: item.itemName }),
  ...(item.itemSpec === undefined ? {} : { itemSpec: item.itemSpec }),
  ...(item.uomCode === undefined ? {} : { uomCode: item.uomCode }),
  ...(item.pickedQty === undefined ? {} : { pickedQty: item.pickedQty }),
  ...(item.lotId === undefined ? {} : { lotId: item.lotId }),
  ...(item.lotNo === undefined ? {} : { lotNo: item.lotNo }),
  ...(item.workOrderId === undefined ? {} : { workOrderId: item.workOrderId }),
  ...(item.lotOqcJudgmentCode === undefined ? {} : { lotOqcJudgmentCode: item.lotOqcJudgmentCode }),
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
  targetTypeCode: string;
  targetId: number;
  inspectionPlanVersionId: number | null;
  lotId: number | null;
  itemId: number;
  targetQty: number;
  uomId: number;
  statusCode: string;
  skipBasisCode: SkipBasisCode | null;
  requestedAt: string;
  itemCode?: string;
  itemSpec?: string | null;
  lotNo?: string | null;
  lotOqcBlockedCode?: string;
}

export const toInspectionRequestDetail = (
  item: InspectionRequestResponse,
): InspectionRequestDetail => ({
  inspectionRequestId: item.inspectionRequestId,
  inspectionRequestNo: item.inspectionRequestNo,
  inspectionTypeCode: item.inspectionTypeCode,
  targetTypeCode: item.targetTypeCode,
  targetId: item.targetId,
  inspectionPlanVersionId: item.inspectionPlanVersionId ?? null,
  lotId: item.lotId ?? null,
  itemId: item.itemId,
  targetQty: item.targetQty,
  uomId: item.uomId,
  statusCode: item.statusCode,
  skipBasisCode: item.skipBasisCode ?? null,
  requestedAt: item.requestedAt,
  ...(item.itemCode === undefined ? {} : { itemCode: item.itemCode }),
  ...(item.itemSpec === undefined ? {} : { itemSpec: item.itemSpec }),
  ...(item.lotNo === undefined ? {} : { lotNo: item.lotNo }),
  ...(item.lotOqcBlockedCode === undefined ? {} : { lotOqcBlockedCode: item.lotOqcBlockedCode }),
});

export type LotDefectRecord = Pick<InspectionResultResponse, 'defects' | 'defectLot' | 'refills'>;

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
  versionNo: number;
  remarks: string;
  lotDefects: LotDefectRecord;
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
  versionNo: item.versionNo ?? 0,
  remarks: item.remarks ?? '',
  lotDefects: {
    defects: item.defects,
    defectLot: item.defectLot ?? null,
    refills: item.refills ?? [],
  },
});

export const latestRound = (rounds: InspectionResultRound[]): InspectionResultRound | null =>
  rounds.reduce<InspectionResultRound | null>(
    (latest, round) =>
      latest === null || round.inspectionRound > latest.inspectionRound ? round : latest,
    null,
  );

export const orderedRounds = (rounds: InspectionResultRound[]): InspectionResultRound[] =>
  rounds.slice().sort((left, right) => left.inspectionRound - right.inspectionRound);
