import { messages } from '@omf-mes/i18n';

import type { StatusWords } from '../../patterns/status-words';
import type { SelectOption } from './types';

export const PLACEHOLDER_APPROVAL_TYPE_CODES = [
  'GOODS_ISSUE_DISPOSAL',
  'INVENTORY_ADJUSTMENT',
  'PURCHASE_ORDER',
  'INBOUND_RECEIPT_CANCEL',
  'GOODS_RECEIPT_CANCEL',
  'GOODS_ISSUE_CANCEL',
  'SHIPMENT_CANCEL',
  'PRODUCTION_RESULT_CORRECT',
  'STOCK_DIRECT_REGISTRATION',
] as const;

export const PLACEHOLDER_REQUEST_STATUS_CODES: readonly string[] = [];

export const approvalTypeLabelOf = (code: string): string =>
  messages.approvalInbox.approvalTypeNames[code] ?? code;

export const requestStatusLabelOf = (code: string): string =>
  messages.approvalInbox.requestStatusNames[code] ?? code;

export const REQUEST_STATUS_WORDS = {
  PENDING: 'Pending',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
} as const satisfies StatusWords;

export const requestStatusToneOf = (code: string): 'info' | 'success' | 'error' | 'idle' =>
  code === 'PENDING'
    ? 'info'
    : code === 'APPROVED'
      ? 'success'
      : code === 'REJECTED'
        ? 'error'
        : 'idle';

export const toCodeOptions = (values: readonly string[]): SelectOption[] =>
  values.map((code) => ({ value: code, label: code }));

export const toApprovalTypeOptions = (values: readonly string[]): SelectOption[] =>
  values.map((code) => ({ value: code, label: approvalTypeLabelOf(code) }));

export const codeNote = (options: readonly SelectOption[]): string | undefined =>
  options.length === 0 ? messages.pendingCode.note : undefined;

export const codePlaceholder = (): string => messages.pendingCode.placeholder;
