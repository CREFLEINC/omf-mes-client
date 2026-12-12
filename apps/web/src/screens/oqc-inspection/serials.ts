import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { toSendableNumber } from './quantity-draft';

type InspectionSerialJudgmentInput = components['schemas']['InspectionSerialJudgmentInput'];
type OqcSerialScan = components['schemas']['OqcSerialScan'];
type OqcSerialStep = components['schemas']['OqcSerialStep'];

const t = messages.oqcInspection.serials;

export type SerialJudgment = InspectionSerialJudgmentInput['judgmentCode'];

export interface SerialRow {
  serialNumberId: number;
  serialNo: string;
  lotNo: string;
  judgment: SerialJudgment;
  previous?: OqcSerialStep;
}

export const checkScannedSerial = (
  scan: OqcSerialScan,
  target: { inspectionRequestId: number; itemId: number; rows: readonly SerialRow[] },
): string | null => {
  if (target.rows.some((row) => row.serialNumberId === scan.serialNumberId))
    return t.duplicate(scan.serialNo);
  if (scan.itemId !== target.itemId) return t.otherItem(scan.serialNo);
  if (
    !scan.pickedRequests.some(
      (request) => request.inspectionRequestId === target.inspectionRequestId,
    )
  ) {
    return t.notPicked(scan.serialNo);
  }
  return null;
};

const OPEN_STATUS_CODES = ['REQUESTED', 'IN_PROGRESS'];

export const requestsToOpen = (
  picked: OqcSerialScan['pickedRequests'],
): OqcSerialScan['pickedRequests'] => {
  const open = picked.filter((request) => OPEN_STATUS_CODES.includes(request.statusCode));
  return open.length > 0 ? open : picked;
};

export const isNgLocked = (row: SerialRow): boolean => row.previous?.firstJudgmentCode === 'OK';

export const toSerialRow = (scan: OqcSerialScan): SerialRow => ({
  serialNumberId: scan.serialNumberId,
  serialNo: scan.serialNo,
  lotNo: scan.lotNo,
  judgment: 'OK',
  ...(scan.shipmentStep === undefined ? {} : { previous: scan.shipmentStep }),
});

export const serialBlockedReason = (
  rows: readonly SerialRow[],
  inspectedQty: number,
  rejectedDraft: string,
): string | null => {
  if (rows.length > inspectedQty) return t.tooMany;
  const rejected = toSendableNumber(rejectedDraft);
  if (rows.filter((row) => row.judgment === 'NG').length > rejected) return t.tooManyNg;
  return null;
};

export const toSerialInputs = (rows: readonly SerialRow[]): InspectionSerialJudgmentInput[] =>
  rows.map((row) => ({ serialNumberId: row.serialNumberId, judgmentCode: row.judgment }));
