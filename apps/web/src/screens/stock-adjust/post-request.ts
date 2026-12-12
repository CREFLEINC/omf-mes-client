import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { PLANT_UTC_OFFSET, plantNowLocal, plantToday } from '../../patterns/plant-time';

type PostRequest = components['schemas']['PostRequest'];

const t = messages.stockAdjust;

export interface PostDraft {
  businessDate: string;
  occurredAtLocal: string;
}

export const EMPTY_POST_DRAFT: PostDraft = { businessDate: '', occurredAtLocal: '' };

export const seedPostDraft = (now: Date): PostDraft => ({
  businessDate: plantToday(now),
  occurredAtLocal: plantNowLocal(now),
});

export interface PostDraftErrors {
  businessDate?: string;
  occurredAt?: string;
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const LOCAL_DATE_TIME_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/;

export const validatePostDraft = (draft: PostDraft): PostDraftErrors => {
  const errors: PostDraftErrors = {};

  if (draft.businessDate === '') {
    errors.businessDate = t.errors.businessDateRequired;
  } else if (!DATE_PATTERN.test(draft.businessDate)) {
    errors.businessDate = t.errors.businessDateFormat;
  }

  if (draft.occurredAtLocal === '') {
    errors.occurredAt = t.errors.occurredAtRequired;
  } else if (!LOCAL_DATE_TIME_PATTERN.test(draft.occurredAtLocal)) {
    errors.occurredAt = t.errors.occurredAtFormat;
  }

  return errors;
};

export const isBusinessDateApart = (draft: PostDraft): boolean => {
  if (Object.keys(validatePostDraft(draft)).length > 0) return false;

  return draft.businessDate !== draft.occurredAtLocal.slice(0, 10);
};

const toOffsetDateTime = (local: string): string => {
  const withSeconds = local.length === 16 ? `${local}:00` : local;

  return `${withSeconds}${PLANT_UTC_OFFSET}`;
};

export const toPostRequest = (draft: PostDraft): PostRequest | null => {
  if (Object.keys(validatePostDraft(draft)).length > 0) return null;

  return {
    businessDate: draft.businessDate,
    occurredAt: toOffsetDateTime(draft.occurredAtLocal),
  };
};

export const POST_FORM_FIELDS: readonly string[] = ['businessDate', 'occurredAt'];
