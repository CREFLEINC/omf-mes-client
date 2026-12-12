import { findSelectableDocumentType, type DocumentTypeEntry } from './document-types';
import { normalizeText, type ProgressFilters } from './filters';

export const DETAIL_SELECTION_KEY = 'sel';

export interface DetailSelection {
  documentTypeCode: DocumentTypeEntry['code'];
  documentId: number;
}

const POSITIVE_INTEGER = /^\d{1,15}$/;

export const readSelectedDocumentId = (params: URLSearchParams): number | null => {
  const raw = params.get(DETAIL_SELECTION_KEY) ?? '';

  return POSITIVE_INTEGER.test(raw) && Number(raw) >= 1 ? Number(raw) : null;
};

export const toDetailSelection = (
  filters: ProgressFilters,
  entries: readonly DocumentTypeEntry[],
  params: URLSearchParams,
): DetailSelection | null => {
  const selected = findSelectableDocumentType(normalizeText(filters.documentType), entries);

  if (selected === null) return null;

  const documentId = readSelectedDocumentId(params);

  if (documentId === null) return null;

  return { documentTypeCode: selected.code, documentId };
};

export const withSelection = (params: URLSearchParams, documentId: number): URLSearchParams => {
  const next = new URLSearchParams(params);

  next.set(DETAIL_SELECTION_KEY, String(documentId));

  return next;
};

export const withoutSelection = (params: URLSearchParams): URLSearchParams => {
  const next = new URLSearchParams(params);

  next.delete(DETAIL_SELECTION_KEY);

  return next;
};
