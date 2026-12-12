import { messages } from '@omf-mes/i18n';

import type { SelectOption } from './types';

export const PLACEHOLDER_APPROVAL_TYPE_CODES = [
  'GOODS_ISSUE_DISPOSAL',
  'INVENTORY_ADJUSTMENT',
  'PURCHASE_ORDER',
  'INBOUND_RECEIPT_CANCEL',
  'GOODS_RECEIPT_CANCEL',
  'GOODS_ISSUE_CANCEL',
  'SHIPMENT_CANCEL',
  'STOCK_DIRECT_REGISTRATION',
] as const;

export const approvalTypeLabelOf = (code: string): string =>
  messages.approvalInbox.approvalTypeNames[code] ?? code;

export const toApprovalTypeOptions = (values: readonly string[]): SelectOption[] =>
  values.map((code) => ({ value: code, label: approvalTypeLabelOf(code) }));

export const codeNote = (options: readonly SelectOption[]): string | undefined =>
  options.length === 0 ? messages.pendingCode.note : undefined;

export const codePlaceholder = (): string => messages.pendingCode.placeholder;
