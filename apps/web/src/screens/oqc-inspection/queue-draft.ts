import type { QueueFilters } from './filters';

export type DraftFilters = Omit<QueueFilters, 'statusCode' | 'overallJudgmentCode'>;

export interface QueueDraft {
  item: string;
  keyword: string;
}

export const EMPTY_DRAFT: QueueDraft = { item: '', keyword: '' };

const POSITIVE_INTEGER = /^\d+$/;

const isIdentifierOrEmpty = (raw: string): boolean => {
  const trimmed = raw.trim();

  if (trimmed === '') return true;

  return POSITIVE_INTEGER.test(trimmed) && Number(trimmed) >= 1;
};

export interface DraftErrors {
  item: boolean;
}

export const validateDraft = (draft: QueueDraft): DraftErrors => ({
  item: !isIdentifierOrEmpty(draft.item),
});

export const hasError = (errors: DraftErrors): boolean => errors.item;

const toIdentifier = (raw: string): number | null => {
  const trimmed = raw.trim();

  return trimmed === '' ? null : Number(trimmed);
};

export const toFilters = (draft: QueueDraft, pendingOnly: boolean): DraftFilters => ({
  itemId: toIdentifier(draft.item),
  keyword: draft.keyword.trim(),
  pendingOnly,
});

export const toDraft = (filters: DraftFilters): QueueDraft => ({
  item: filters.itemId === null ? '' : String(filters.itemId),
  keyword: filters.keyword,
});
