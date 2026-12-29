import { isTransientStatus, type ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import type { OutboxDraft } from '../../patterns/outbox';
import { verdictTextOf } from '../putaway/direct';
import { plantToday } from '../../patterns/plant-time';
import {
  RETURN_PATH,
  type MaterialReturn,
  type MaterialReturnLotLookup,
  type MaterialReturnReceive,
  type ReturnWorkOrderLot,
} from './queries';

export interface ReturnLot {
  lotId: number;
  lotNo: string;
  itemId: number;
  itemCode: string;
  itemName: string;
  uomCode: string;
  returnableQty: number;
  suggestedQty: number | null;
  fieldReturnQty: number | null;
  issueWarehouseId: number;
  issueWarehouseName: string;
  pickedWorkOrderId: number | null;
}

export const fieldReturnQtyOf = (source: { fieldReturnPendingQty?: number }): number | null =>
  source.fieldReturnPendingQty !== undefined && source.fieldReturnPendingQty > 0
    ? source.fieldReturnPendingQty
    : null;

export const lotOf = (
  lookup: MaterialReturnLotLookup,
  picked: { workOrderId: number; lot: ReturnWorkOrderLot } | null = null,
): ReturnLot => ({
  lotId: lookup.lotId,
  lotNo: lookup.lotNo,
  itemId: lookup.item.itemId,
  itemCode: lookup.item.itemCode,
  itemName: lookup.item.itemName,
  uomCode: lookup.uom.uomCode,
  returnableQty: lookup.returnableQty,
  suggestedQty: (lookup.suggestedQty as number | undefined) ?? null,
  fieldReturnQty: fieldReturnQtyOf(picked === null ? lookup : picked.lot),
  issueWarehouseId: lookup.issueWarehouse.warehouseId,
  issueWarehouseName: lookup.issueWarehouse.warehouseName,
  pickedWorkOrderId: picked?.workOrderId ?? null,
});

export const qtyText = (qty: number, uomCode: string): string =>
  `${qty.toLocaleString('en-US', { maximumFractionDigits: 6 })} ${uomCode}`.trim();

export const parseQty = (text: string): number | null => {
  const trimmed = text.replace(/,/g, '').trim();
  if (trimmed === '') return null;
  const parsed = Number(trimmed);

  return Number.isFinite(parsed) ? parsed : null;
};

export type QtyProblem = 'range' | 'integer';

export const qtyProblemOf = (text: string, lot: ReturnLot): QtyProblem | null => {
  const qty = parseQty(text);
  if (qty === null) return null;
  if (lot.uomCode === 'EA' && !Number.isInteger(qty)) return 'integer';
  if (!(qty > 0) || qty > lot.returnableQty) return 'range';

  return null;
};

export const defaultQtyInputOf = (lot: ReturnLot): string => {
  const qty = lot.fieldReturnQty ?? lot.suggestedQty;

  return qty !== null && qty > 0 && qty <= lot.returnableQty ? String(qty) : '';
};

export const qtyReady = (text: string, lot: ReturnLot): boolean =>
  parseQty(text) !== null && qtyProblemOf(text, lot) === null;

export interface ReturnTarget {
  locationId: number;
  locationCode: string;
  placeName: string;
  warehouseName: string;
  confirmUndesignated: boolean;
}

export const toReceiveBody = (
  lot: ReturnLot,
  qty: number,
  target: ReturnTarget | null,
  now: Date,
): MaterialReturnReceive => ({
  businessDate: plantToday(now),
  occurredAt: now.toISOString(),
  lines: [
    {
      lotId: lot.lotId,
      returnQty: qty,
      ...(lot.pickedWorkOrderId === null ? {} : { workOrderId: lot.pickedWorkOrderId }),
      ...(target === null
        ? {}
        : {
            destinationLocationId: target.locationId,
            ...(target.confirmUndesignated ? { confirmUndesignated: true } : {}),
          }),
    },
  ],
});

export const isReturnQueued = (
  queued: readonly { body?: unknown }[],
  workOrderId: number,
  lotId: number,
): boolean =>
  queued.some((entry) =>
    (entry.body as MaterialReturnReceive).lines.some(
      (line) =>
        line.lotId === lotId &&
        (line.workOrderId === undefined || line.workOrderId === workOrderId),
    ),
  );

export const toReturnDraft = (
  lot: ReturnLot,
  body: MaterialReturnReceive,
  idempotencyKey: string,
  workerNo: string,
): OutboxDraft => ({
  label: messages.materialReturn.pda.title,
  summary: `${lot.lotNo} ${qtyText(body.lines[0]?.returnQty ?? 0, lot.uomCode)}`,
  workerNo,
  idempotencyKey,
  method: 'POST',
  path: RETURN_PATH,
  body,
  occurredAt: body.occurredAt,
  confirmation: 'pending',
});

export const NOT_PRODUCTION_WAREHOUSE = 'NOT_PRODUCTION_WAREHOUSE';

export const UNDESIGNATED_NEEDS_CONFIRM = 'UNDESIGNATED_NEEDS_CONFIRM';

export type SendFailure =
  { kind: 'queue' } | { kind: 'confirm' } | { kind: 'rejected'; message: string | null };

interface ErrorLine {
  code: string;
  field: string | undefined;
  message: string;
}

const linesOf = (error: ApiError): ErrorLine[] =>
  error.kind === 'validation' || error.kind === 'stateLocked'
    ? error.errors.map((item) => ({ code: item.code, field: item.field, message: item.message }))
    : error.kind === 'network' || error.code === undefined
      ? []
      : [{ code: error.code, field: undefined, message: error.message ?? '' }];

const codesOf = (error: ApiError): string[] => linesOf(error).map((line) => line.code);

const messageOf = (error: ApiError): string | null => {
  const text =
    error.kind === 'validation' || error.kind === 'stateLocked'
      ? error.errors
          .map((item) => item.message.trim())
          .filter((line) => line !== '')
          .join(' ')
      : error.kind === 'network'
        ? ''
        : (error.message ?? '').trim();

  return text === '' ? null : text;
};

const RETURNABLE_IN_MESSAGE = /\(\D*?([\d.,]+)\s*\)\s*$/u;

const reasonOfLine = (line: ErrorLine, uomCode: string): string | null => {
  const r = messages.materialReturn.reason;

  switch (line.code) {
    case 'NOT_RETURNABLE':
    case 'NOTHING_TO_RETURN':
    case 'WORK_ORDER_MISMATCH':
    case NOT_PRODUCTION_WAREHOUSE:
    case 'STAGING':
      return r[line.code];
    case 'INVALID':
      return line.field?.endsWith('.lotId') === true ? r.lotMissing : null;
    case 'RANGE': {
      const found = RETURNABLE_IN_MESSAGE.exec(line.message)?.[1];
      if (line.field?.endsWith('.returnQty') !== true || found === undefined) return null;
      const qty = Number(found.replace(/,/g, ''));

      return r.overReturnable(Number.isFinite(qty) ? qtyText(qty, uomCode) : found);
    }
    default:
      return verdictTextOf(line.code);
  }
};

export const reasonOf = (error: ApiError, uomCode = ''): string | null => {
  if (error.kind === 'network') return null;
  const known = linesOf(error)
    .map((line) => reasonOfLine(line, uomCode))
    .filter((text): text is string => text !== null);

  return known.length > 0 ? [...new Set(known)].join(' ') : messageOf(error);
};

export const sendFailureOf = (error: ApiError, uomCode = ''): SendFailure => {
  if (error.kind === 'network') return { kind: 'queue' };
  if (error.kind === 'http' && isTransientStatus(error.status)) return { kind: 'queue' };
  if (codesOf(error).includes(UNDESIGNATED_NEEDS_CONFIRM)) return { kind: 'confirm' };

  return { kind: 'rejected', message: reasonOf(error, uomCode) };
};

export const lookupMessageOf = (error: ApiError): string | null =>
  error.kind === 'network' || error.status === 404 ? null : reasonOf(error);

export type LocationLookupFailure =
  | { kind: 'notFound' }
  | { kind: 'notProduction' }
  | { kind: 'rejected'; message: string }
  | { kind: 'failed' };

export const locationLookupFailureOf = (error: ApiError): LocationLookupFailure => {
  if (error.kind === 'network') return { kind: 'failed' };
  if (codesOf(error).includes(NOT_PRODUCTION_WAREHOUSE)) return { kind: 'notProduction' };
  if (error.status === 404) return { kind: 'notFound' };
  const known = linesOf(error)
    .map((line) => reasonOfLine(line, ''))
    .filter((text): text is string => text !== null);

  return known.length > 0 ? { kind: 'rejected', message: known.join(' ') } : { kind: 'failed' };
};

export type Done =
  | {
      kind: 'located';
      lot: ReturnLot;
      qty: number;
      placeName: string;
      warehouseName: string;
    }
  | { kind: 'staged'; lot: ReturnLot; qty: number }
  | { kind: 'whole'; lot: ReturnLot; qty: number; warehouseName: string };

export const doneOf = (
  lot: ReturnLot,
  qty: number,
  target: ReturnTarget | null,
  response: MaterialReturn | null,
): Done => {
  if (target === null) {
    const line = response?.lines?.[0];
    return line !== undefined && (line.putawayTaskId ?? null) === null
      ? { kind: 'whole', lot, qty, warehouseName: lot.issueWarehouseName }
      : { kind: 'staged', lot, qty };
  }
  const code = response?.lines?.[0]?.destinationLocationCode ?? target.locationCode;
  const placeName = code === target.locationCode ? target.placeName : code;

  return { kind: 'located', lot, qty, placeName, warehouseName: target.warehouseName };
};
