import type { QueueFilters } from './filters';

export type DraftFilters = Omit<QueueFilters, 'statusCode' | 'pendingOnly' | 'overallJudgmentCode'>;

export interface QueueDraft {
  item: string;
  supplier: string;
  keyword: string;
}

export const EMPTY_DRAFT: QueueDraft = { item: '', supplier: '', keyword: '' };

const POSITIVE_INTEGER = /^\d+$/;

const isIdentifierOrEmpty = (raw: string): boolean => {
  const trimmed = raw.trim();

  if (trimmed === '') return true;

  return POSITIVE_INTEGER.test(trimmed) && Number(trimmed) >= 1;
};

export interface DraftErrors {
  item: boolean;
  supplier: boolean;
}

export const validateDraft = (draft: QueueDraft): DraftErrors => ({
  item: !isIdentifierOrEmpty(draft.item),
  supplier: !isIdentifierOrEmpty(draft.supplier),
});

export const hasError = (errors: DraftErrors): boolean => errors.item || errors.supplier;

const toIdentifier = (raw: string): number | null => {
  const trimmed = raw.trim();

  return trimmed === '' ? null : Number(trimmed);
};

export const toFilters = (draft: QueueDraft): DraftFilters => ({
  itemId: toIdentifier(draft.item),
  supplierId: toIdentifier(draft.supplier),
  keyword: draft.keyword.trim(),
});

export const toDraft = (filters: DraftFilters): QueueDraft => ({
  item: filters.itemId === null ? '' : String(filters.itemId),
  supplier: filters.supplierId === null ? '' : String(filters.supplierId),
  keyword: filters.keyword,
});
