import { messages } from '@omf-mes/i18n';

import type { AssignmentMode, ShipmentRequestLineDraft } from './types';

const t = messages.shipmentRequestCreate;

export const HEADER_FORM_FIELDS: readonly string[] = [
  'businessUnitId',
  'customerId',
  'shipToPartnerId',
  'requestedShipDate',
];

export type LineFieldName = 'itemId' | 'uomId' | 'requestedQty' | 'allocatedQty' | 'warehouseId';

export const lineFieldId = (key: string, field: LineFieldName): string => `${key}.${field}`;

export interface HeaderDraft {
  businessUnitId: string;
  customerId: string;
  shipToPartnerId: string;
  requestedShipDate: string;
}

export const validateHeader = (
  mode: AssignmentMode,
  draft: HeaderDraft,
): Record<string, string> => {
  const errors: Record<string, string> = {};

  if (draft.businessUnitId === '') errors.businessUnitId = t.errors.businessUnitRequired;
  if (draft.requestedShipDate === '') errors.requestedShipDate = t.errors.requestedShipDateRequired;

  if (mode === 'standalone') {
    if (draft.customerId === '') errors.customerId = t.errors.customerRequired;
    if (draft.shipToPartnerId === '') errors.shipToPartnerId = t.errors.shipToPartnerRequired;
  }

  return errors;
};

export type QtyRead = { kind: 'empty' } | { kind: 'invalid' } | { kind: 'qty'; value: number };

export const readQty = (raw: string): QtyRead => {
  const text = raw.trim();

  if (text === '') return { kind: 'empty' };

  const value = Number(text);

  if (!Number.isFinite(value)) return { kind: 'invalid' };

  return { kind: 'qty', value };
};

export interface LineValidation {
  errors: Record<string, string>;
  isIncomplete: boolean;
}

const requestedQtyError = (line: ShipmentRequestLineDraft): string | null => {
  if (line.salesOrderLineId !== null) return null;

  const read = readQty(line.requestedQty);

  if (read.kind === 'empty') return null;
  if (read.kind === 'invalid') return t.errors.qtyNotNumber;

  return read.value <= 0 ? t.errors.requestedQtyNotPositive : null;
};

const isIncompleteLine = (line: ShipmentRequestLineDraft): boolean =>
  line.salesOrderLineId === null &&
  (line.itemId === '' || line.uomId === '' || readQty(line.requestedQty).kind === 'empty');

const allocatedQtyError = (line: ShipmentRequestLineDraft): string | null => {
  const read = readQty(line.allocatedQty);

  if (read.kind === 'empty') return null;
  if (read.kind === 'invalid') return t.errors.qtyNotNumber;
  if (read.value < 0) return t.errors.allocatedQtyNegative;
  if (line.splitOf !== null) return null;

  const requested = readQty(line.requestedQty);

  if (requested.kind === 'qty' && read.value > requested.value) {
    return t.errors.allocatedQtyOverRequested(requested.value);
  }

  return null;
};

export const isSendingLine = (line: ShipmentRequestLineDraft): boolean => {
  const read = readQty(line.allocatedQty);

  return read.kind === 'qty' && read.value >= 1;
};

export interface SplitGroup {
  originKey: string;
  salesOrderLineNo: number | null;
  remaining: number;
  total: number;
  lines: ShipmentRequestLineDraft[];
  isOver: boolean;
}

const exceeds = (total: number, remaining: number): boolean =>
  Math.round(total * 1e6) > Math.round(remaining * 1e6);

const qtyOf = (raw: string): number => {
  const read = readQty(raw);

  return read.kind === 'qty' ? read.value : 0;
};

export const splitGroupsOf = (lines: readonly ShipmentRequestLineDraft[]): SplitGroup[] =>
  lines
    .filter(
      (origin) => origin.splitOf === null && lines.some((line) => line.splitOf === origin.key),
    )
    .map((origin) => {
      const group = lines.filter((line) => line.key === origin.key || line.splitOf === origin.key);
      const remaining = qtyOf(origin.requestedQty);
      const total = group.reduce((sum, line) => sum + qtyOf(line.allocatedQty), 0);

      return {
        originKey: origin.key,
        salesOrderLineNo: origin.salesOrderLineNo,
        remaining,
        total,
        lines: group,
        isOver: exceeds(total, remaining),
      };
    });

export const linesMissingWarehouse = (
  lines: readonly ShipmentRequestLineDraft[],
): ShipmentRequestLineDraft[] =>
  lines.filter((line) => line.warehouseId === '' && isSendingLine(line));

export const validateLines = (lines: readonly ShipmentRequestLineDraft[]): LineValidation => {
  const errors: Record<string, string> = {};
  const startedPicking = lines.some((line) => line.warehouseId !== '');

  for (const line of linesMissingWarehouse(lines)) {
    if (startedPicking && !line.warehouseCleared) {
      errors[lineFieldId(line.key, 'warehouseId')] = t.errors.warehouseRequired;
    }
  }

  for (const line of lines) {
    if (line.salesOrderLineId === null) {
      const requestedError = requestedQtyError(line);

      if (requestedError !== null) errors[lineFieldId(line.key, 'requestedQty')] = requestedError;
    }

    const allocatedError = allocatedQtyError(line);

    if (allocatedError !== null) errors[lineFieldId(line.key, 'allocatedQty')] = allocatedError;
  }

  return { errors, isIncomplete: lines.some(isIncompleteLine) };
};

export const hasAllocatableLine = (lines: readonly ShipmentRequestLineDraft[]): boolean =>
  lines.some((line) => {
    const read = readQty(line.allocatedQty);

    return read.kind === 'qty' && read.value >= 1;
  });
