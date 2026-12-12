import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { isSupportedScope, needsWorkOrder } from './codes';
import type { NoticeView } from './types';

const t = messages.notice;

type NoticeCreate = components['schemas']['NoticeCreate'];

export interface NoticeDraft {
  title: string;
  body: string;
  startDate: string;
  endDate: string;
  acknowledgeRequired: boolean;
  scopeCode: string;
  workOrder: string;
}

export const EMPTY_DRAFT: NoticeDraft = {
  title: '',
  body: '',
  startDate: '',
  endDate: '',
  acknowledgeRequired: false,
  scopeCode: '',
  workOrder: '',
};

const todayDate = (now: Date = new Date()): string =>
  `${String(now.getFullYear())}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

export const newDraft = (now?: Date): NoticeDraft => ({
  ...EMPTY_DRAFT,
  startDate: todayDate(now),
});

export const toDraft = (view: NoticeView): NoticeDraft => ({
  title: view.title,
  body: view.body,
  startDate: view.startDate,
  endDate: view.endDate ?? '',
  acknowledgeRequired: view.acknowledgeRequired,
  scopeCode: view.scopeCode,
  workOrder: view.targetWorkOrderId === null ? '' : String(view.targetWorkOrderId),
});

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export const isCalendarDate = (value: string): boolean => {
  const match = DATE_PATTERN.exec(value);
  if (match === null) return false;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);

  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
};

export type DraftErrors = Partial<Record<keyof NoticeDraft, string>>;

export const validateDraft = (draft: NoticeDraft): DraftErrors => {
  const errors: DraftErrors = {};

  if (draft.title.trim() === '') errors.title = t.form.requiredTitle;
  if (draft.body.trim() === '') errors.body = t.form.requiredBody;

  if (draft.startDate === '') {
    errors.startDate = t.form.requiredStartDate;
  } else if (!isCalendarDate(draft.startDate)) {
    errors.startDate = t.form.invalidDate;
  }

  if (draft.endDate !== '' && !isCalendarDate(draft.endDate)) {
    errors.endDate = t.form.invalidDate;
  } else if (draft.endDate !== '' && draft.startDate !== '' && draft.endDate < draft.startDate) {
    errors.endDate = t.form.invalidEndDate;
  }

  if (draft.scopeCode === '') {
    errors.scopeCode = t.form.requiredScope;
  } else if (!isSupportedScope(draft.scopeCode)) {
    errors.scopeCode = t.form.unsupportedScope;
  }

  if (needsWorkOrder(draft.scopeCode)) {
    if (draft.workOrder === '') errors.workOrder = t.form.requiredWorkOrder;
  } else if (draft.workOrder !== '') {
    errors.workOrder = t.form.workOrderNotAllowed;
  }

  return errors;
};

export const hasErrors = (errors: DraftErrors): boolean => Object.keys(errors).length > 0;

export const toCreateBody = (draft: NoticeDraft): NoticeCreate => ({
  title: draft.title.trim(),
  body: draft.body.trim(),
  startDate: draft.startDate,
  acknowledgeRequired: draft.acknowledgeRequired,
  scopeCode: draft.scopeCode as NoticeCreate['scopeCode'],
  ...(draft.endDate === '' ? {} : { endDate: draft.endDate }),
  ...(needsWorkOrder(draft.scopeCode) ? { targetWorkOrderId: Number(draft.workOrder) } : {}),
});
