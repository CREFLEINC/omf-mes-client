import { PLANT_UTC_OFFSET, plantToday } from '../../patterns/plant-time';

import { resolveBomComponentId } from './bom-origin';
import type {
  MaterialIssueLineDraft,
  MaterialIssueRequestCreate,
  MaterialIssueRequestCreateLine,
  ShortageLineView,
} from './types';
import { readQty } from './validation';

const POSITIVE_INTEGER = /^\d+$/;

const readId = (raw: string): number | null => {
  const text = raw.trim();

  return POSITIVE_INTEGER.test(text) && Number(text) >= 1 ? Number(text) : null;
};

const pad = (value: number, length: number): string => String(value).padStart(length, '0');

const offsetText = (at: Date): string => {
  const minutes = -at.getTimezoneOffset();
  const sign = minutes < 0 ? '-' : '+';
  const absolute = Math.abs(minutes);

  return `${sign}${pad(Math.floor(absolute / 60), 2)}:${pad(absolute % 60, 2)}`;
};

export const toBusinessDate = (now: Date): string => plantToday(now);

const toLocalDate = (now: Date): string =>
  `${String(now.getFullYear())}-${pad(now.getMonth() + 1, 2)}-${pad(now.getDate(), 2)}`;

export const toOccurredAt = (now: Date): string =>
  `${toLocalDate(now)}T${pad(now.getHours(), 2)}:${pad(now.getMinutes(), 2)}:${pad(
    now.getSeconds(),
    2,
  )}${offsetText(now)}`;

export const toRequiredAt = (date: string, time: string): string | null => {
  const day = date.trim();
  const clock = time.trim();

  if (day === '' || clock === '') return null;

  const withSeconds = clock.length === 5 ? `${clock}:00` : clock;

  return `${day}T${withSeconds}${PLANT_UTC_OFFSET}`;
};

const toLine = (
  line: MaterialIssueLineDraft,
  shortage: readonly ShortageLineView[],
): MaterialIssueRequestCreateLine | null => {
  const requested = readQty(line.requestedQty);

  if (requested.kind !== 'qty' || requested.value <= 0) return null;

  const itemId = readId(line.itemId);
  const uomId = readId(line.uomId);

  if (itemId === null || uomId === null) return null;

  const bomComponentId = line.bomComponentId ?? resolveBomComponentId(itemId, shortage, uomId);

  return {
    ...(bomComponentId === null ? {} : { bomComponentId }),
    itemId,
    requestedQty: requested.value,
    uomId,
  };
};

export interface MaterialIssueRequestInput {
  workOrderId: string;
  destinationLocationId: string;
  requiredDate: string;
  requiredTime: string;
  reasonCode: string;
  remarks: string;
  lines: readonly MaterialIssueLineDraft[];
  shortage: readonly ShortageLineView[];
  sourceWarehouseId?: string;
  destinationOptional?: boolean;
  acceptPlannedOverride?: boolean;
}

export const toMaterialIssueRequestBody = (
  input: MaterialIssueRequestInput,
  now: Date,
): MaterialIssueRequestCreate | null => {
  const workOrderId = readId(input.workOrderId);
  const destinationLocationId = readId(input.destinationLocationId);

  if (workOrderId === null) return null;
  if (destinationLocationId === null && input.destinationOptional !== true) return null;

  const sourceWarehouseId = readId(input.sourceWarehouseId ?? '');

  const lines: MaterialIssueRequestCreateLine[] = [];

  for (const line of input.lines) {
    if (
      line.conversionUnavailable ||
      input.shortage.some(
        (item) =>
          item.itemId === Number(line.itemId) &&
          item.uomId === Number(line.uomId) &&
          item.conversionSource === 'NONE',
      )
    )
      continue;
    const created = toLine(line, input.shortage);

    if (created !== null) lines.push(created);
  }

  if (lines.length === 0) return null;

  const requiredAt = toRequiredAt(input.requiredDate, input.requiredTime);
  const reasonCode = input.reasonCode.trim();
  const remarks = input.remarks.trim();

  return {
    workOrderId,
    ...(destinationLocationId === null ? {} : { destinationLocationId }),
    ...(sourceWarehouseId === null ? {} : { sourceWarehouseId }),
    ...(input.acceptPlannedOverride === true ? { acceptPlannedOverride: true } : {}),
    ...(requiredAt === null ? {} : { requiredAt }),
    ...(reasonCode === '' ? {} : { reasonCode }),
    ...(remarks === '' ? {} : { remarks }),
    lines,
    businessDate: toBusinessDate(now),
    occurredAt: toOccurredAt(now),
  };
};

export interface SubmissionStamp {
  fingerprint: string;
  at: Date;
}

const fingerprintOf = (input: MaterialIssueRequestInput): string =>
  JSON.stringify({
    workOrderId: input.workOrderId,
    destinationLocationId: input.destinationLocationId,
    requiredDate: input.requiredDate,
    requiredTime: input.requiredTime,
    reasonCode: input.reasonCode,
    remarks: input.remarks,
    sourceWarehouseId: input.sourceWarehouseId ?? '',
    acceptPlannedOverride: input.acceptPlannedOverride === true,
    lines: input.lines.map((line) => ({
      bomComponentId:
        line.bomComponentId ??
        resolveBomComponentId(Number(line.itemId), input.shortage, Number(line.uomId)),
      itemId: line.itemId,
      uomId: line.uomId,
      requestedQty: line.requestedQty,
    })),
  });

export const stampSubmission = (
  previous: SubmissionStamp | null,
  input: MaterialIssueRequestInput,
  now: Date,
): SubmissionStamp => {
  const fingerprint = fingerprintOf(input);

  return previous !== null && previous.fingerprint === fingerprint
    ? previous
    : { fingerprint, at: now };
};
