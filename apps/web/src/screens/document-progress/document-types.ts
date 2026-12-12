import type { paths } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import type { SelectOption } from './types';

const typeNames = messages.documentProgress.documentTypes;

export type DocumentTypeCode =
  paths['/logistics/document-progress']['get']['parameters']['query']['documentTypeCode'];

export type CancelableDocumentTypeCode =
  paths['/logistics/document-progress/{documentTypeCode}/{documentId}:request-cancel']['post']['parameters']['path']['documentTypeCode'];

export type CancelResource = 'goods-receipts' | 'inbound-receipts' | 'goods-issues';

export interface CancelTargetDescriptor {
  documentTypeCode: CancelableDocumentTypeCode;
  resource: CancelResource;
}

export interface DocumentTypeEntry {
  code: DocumentTypeCode;
  label: string;
  cancelResource: CancelResource | null;
  disabledReason: string | null;
}

export const DOCUMENT_TYPES: readonly DocumentTypeEntry[] = [
  {
    code: 'PURCHASE_ORDER',
    label: typeNames.PURCHASE_ORDER,
    cancelResource: null,
    disabledReason: null,
  },
  {
    code: 'INBOUND_RECEIPT',
    label: typeNames.INBOUND_RECEIPT,
    cancelResource: 'inbound-receipts',
    disabledReason: null,
  },
  {
    code: 'GOODS_RECEIPT',
    label: typeNames.GOODS_RECEIPT,
    cancelResource: 'goods-receipts',
    disabledReason: null,
  },
  {
    code: 'MATERIAL_ISSUE_REQUEST',
    label: typeNames.MATERIAL_ISSUE_REQUEST,
    cancelResource: null,
    disabledReason: null,
  },
  {
    code: 'PICKING_ORDER',
    label: typeNames.PICKING_ORDER,
    cancelResource: null,
    disabledReason: null,
  },
  {
    code: 'STOCK_TRANSFER',
    label: typeNames.STOCK_TRANSFER,
    cancelResource: null,
    disabledReason: null,
  },
  {
    code: 'SUBCONTRACT_ISSUE',
    label: typeNames.SUBCONTRACT_ISSUE,
    cancelResource: null,
    disabledReason: null,
  },
  {
    code: 'SUBCONTRACT_RECEIPT',
    label: typeNames.SUBCONTRACT_RECEIPT,
    cancelResource: null,
    disabledReason: null,
  },
  {
    code: 'GOODS_ISSUE',
    label: typeNames.GOODS_ISSUE,
    cancelResource: 'goods-issues',
    disabledReason: null,
  },
];

export const documentTypeName = (code: string): string =>
  (typeNames as Record<string, string | undefined>)[code] ?? code;

export const subTypeGroupOf = (code: string): 'RECEIPT_TYPE' | 'ISSUE_TYPE' | null => {
  if (code === 'GOODS_RECEIPT' || code === 'SUBCONTRACT_RECEIPT') return 'RECEIPT_TYPE';
  if (code === 'GOODS_ISSUE' || code === 'SUBCONTRACT_ISSUE') return 'ISSUE_TYPE';

  return null;
};

export const isDocumentTypeListPending = (entries: readonly DocumentTypeEntry[]): boolean =>
  entries.length === 0;

export const findDocumentType = (
  code: string,
  entries: readonly DocumentTypeEntry[],
): DocumentTypeEntry | null => entries.find((entry) => entry.code === code) ?? null;

export const findSelectableDocumentType = (
  code: string,
  entries: readonly DocumentTypeEntry[],
): DocumentTypeEntry | null => {
  const entry = findDocumentType(code, entries);

  if (entry === null) return null;

  return entry.disabledReason === null ? entry : null;
};

export const cancelResourceOf = (
  code: string,
  entries: readonly DocumentTypeEntry[],
): CancelResource | null => findSelectableDocumentType(code, entries)?.cancelResource ?? null;

export const cancelTargetOf = (
  code: string,
  entries: readonly DocumentTypeEntry[],
): CancelTargetDescriptor | null => {
  const entry = findSelectableDocumentType(code, entries);

  if (entry === null || entry.cancelResource === null) return null;
  if (
    entry.code !== 'INBOUND_RECEIPT' &&
    entry.code !== 'GOODS_RECEIPT' &&
    entry.code !== 'GOODS_ISSUE'
  ) {
    return null;
  }

  return { documentTypeCode: entry.code, resource: entry.cancelResource };
};

export const toDocumentTypeOptions = (entries: readonly DocumentTypeEntry[]): SelectOption[] =>
  entries.map((entry) => ({
    value: entry.code,
    label: entry.label,
    ...(entry.disabledReason === null ? {} : { disabled: true }),
  }));

export const describeDisabledTypes = (
  entries: readonly DocumentTypeEntry[],
): string | undefined => {
  const blocked = entries.filter((entry) => entry.disabledReason !== null);

  if (blocked.length === 0) return undefined;

  return blocked.map((entry) => `${entry.label}: ${entry.disabledReason ?? ''}`).join(' · ');
};
