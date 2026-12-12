import { messages } from '@omf-mes/i18n';

import type { MaterialIssueLineDraft } from './types';

const t = messages.materialIssueRequest;

export const HEADER_FORM_FIELDS: readonly string[] = [
  'workOrderId',
  'destinationLocationId',
  'requiredAt',
  'reasonCode',
  'remarks',
  'lines',
];

export type LineFieldName = 'itemId' | 'uomId' | 'requestedQty';

export const lineFieldId = (key: string, field: LineFieldName): string => `${key}.${field}`;

export type QtyRead = { kind: 'empty' } | { kind: 'invalid' } | { kind: 'qty'; value: number };

const DECIMAL_TEXT = /^-?\d+(\.\d+)?$/;

export const readQty = (raw: string): QtyRead => {
  const text = raw.trim();

  if (text === '') return { kind: 'empty' };

  if (!DECIMAL_TEXT.test(text)) return { kind: 'invalid' };

  const value = Number(text);

  if (!Number.isFinite(value)) return { kind: 'invalid' };

  return { kind: 'qty', value };
};

export interface HeaderDraft {
  workOrderId: string;
  warehouseId: string;
  destinationLocationId: string;
  requiredDate: string;
  requiredTime: string;
  reasonCode: string;
  remarks: string;
}

export const validateHeader = (
  draft: HeaderDraft,
  options: { destinationOptional?: boolean } = {},
): Record<string, string> => {
  const errors: Record<string, string> = {};

  if (draft.destinationLocationId === '' && options.destinationOptional !== true) {
    errors.destinationLocationId = t.errors.destinationRequired;
  }

  const hasDate = draft.requiredDate.trim() !== '';
  const hasTime = draft.requiredTime.trim() !== '';

  if (hasDate && !hasTime) errors.requiredAt = t.errors.requiredTimeMissing;
  if (!hasDate && hasTime) errors.requiredAt = t.errors.requiredDateMissing;

  return errors;
};

export interface LineValidation {
  errors: Record<string, string>;
}

const requestedQtyError = (raw: string): string | null => {
  const read = readQty(raw);

  if (read.kind === 'empty') return null;
  if (read.kind === 'invalid') return t.errors.requestedQtyNotNumber;

  return read.value < 0 ? t.errors.requestedQtyNotPositive : null;
};

export const validateLines = (lines: readonly MaterialIssueLineDraft[]): LineValidation => {
  const errors: Record<string, string> = {};

  for (const line of lines) {
    if (line.itemId === '') errors[lineFieldId(line.key, 'itemId')] = t.errors.itemRequired;
    if (line.uomId === '') errors[lineFieldId(line.key, 'uomId')] = t.errors.uomRequired;

    const qtyError = requestedQtyError(line.requestedQty);

    if (qtyError !== null) errors[lineFieldId(line.key, 'requestedQty')] = qtyError;
  }

  return { errors };
};

export const hasRequestableLine = (lines: readonly MaterialIssueLineDraft[]): boolean =>
  lines.some((line) => {
    const read = readQty(line.requestedQty);

    return read.kind === 'qty' && read.value > 0;
  });

export const hasReasonOrRemarks = (reasonCode: string, remarks: string): boolean =>
  reasonCode.trim() !== '' || remarks.trim() !== '';

export const visibleHeaderErrors = (
  errors: Record<string, string>,
  touched: Record<string, boolean>,
  hasAttemptedPublish: boolean,
): Record<string, string> =>
  hasAttemptedPublish
    ? errors
    : Object.fromEntries(Object.entries(errors).filter(([field]) => touched[field] === true));

export interface PublishBlockInput {
  header: HeaderDraft;
  lines: readonly MaterialIssueLineDraft[];
  isSaving: boolean;
  hasPublished: boolean;
  destinationOptional?: boolean;
}

export const publishBlockReason = (input: PublishBlockInput): string | null => {
  const { header } = input;

  if (input.hasPublished) return t.actionReasons.alreadyPublished;
  if (input.isSaving) return t.actionReasons.saving;
  if (header.workOrderId === '') return t.actionReasons.noWorkOrder;
  if (header.destinationLocationId === '' && input.destinationOptional !== true) {
    return t.actionReasons.noDestination;
  }
  if (!hasRequestableLine(input.lines)) return t.actionReasons.noRequestableLine;
  if (Object.keys(validateLines(input.lines).errors).length > 0) return t.actionReasons.lineInvalid;

  if (
    Object.keys(validateHeader(header, { destinationOptional: input.destinationOptional })).length >
    0
  ) {
    return t.actionReasons.requiredAtIncomplete;
  }

  if (!hasReasonOrRemarks(header.reasonCode, header.remarks)) {
    return t.actionReasons.noReasonOrRemarks;
  }

  return null;
};
