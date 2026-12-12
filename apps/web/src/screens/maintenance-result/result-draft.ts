import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { EQUIPMENT_TARGET } from './types';

const t = messages.maintenanceResult;

type MaintenanceResultCreate = components['schemas']['MaintenanceResultCreate'];

export interface PartDraft {
  key: string;
  sparePartId: string;
  partName: string;
  usedQty: string;
  goodsIssueId: string;
}

export interface ResultDraft {
  target: string;
  order: string;
  startedAt: string;
  finishedAt: string;
  resultNote: string;
  performer: string;
  isOutsourced: boolean;
  vendorName: string;
  parts: PartDraft[];
}

export const EMPTY_DRAFT: ResultDraft = {
  target: '',
  order: '',
  startedAt: '',
  finishedAt: '',
  resultNote: '',
  performer: '',
  isOutsourced: false,
  vendorName: '',
  parts: [],
};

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

const isPositiveQty = (value: string): boolean => {
  const parsed = Number(value);

  return value.trim() !== '' && Number.isFinite(parsed) && parsed > 0;
};

export type DraftErrors = Partial<Record<keyof ResultDraft, string>>;

export const validateDraft = (draft: ResultDraft): DraftErrors => {
  const errors: DraftErrors = {};

  if (draft.target === '') errors.target = t.form.requiredTarget;

  if (draft.startedAt === '') {
    errors.startedAt = t.form.requiredStartedAt;
  } else if (!isCalendarDate(draft.startedAt)) {
    errors.startedAt = t.filters.periodInvalid;
  }

  if (draft.finishedAt !== '') {
    if (!isCalendarDate(draft.finishedAt)) {
      errors.finishedAt = t.filters.periodInvalid;
    } else if (draft.startedAt !== '' && draft.finishedAt < draft.startedAt) {
      errors.finishedAt = t.form.invalidFinishedAt;
    }
  }

  if (draft.resultNote.trim() === '') errors.resultNote = t.form.requiredResultNote;

  if (draft.isOutsourced) {
    if (draft.vendorName.trim() === '') errors.vendorName = t.form.requiredVendor;
    if (draft.performer !== '') errors.performer = t.form.outsourcedPerformer;
  } else if (draft.performer === '') {
    errors.performer = t.form.requiredPerformer;
  }

  if (draft.parts.some((part) => !isPositiveQty(part.usedQty))) {
    errors.parts = t.form.requiredPartQty;
  } else {
    const ids = draft.parts.map((part) => part.sparePartId).filter((id) => id !== '');

    if (new Set(ids).size !== ids.length) errors.parts = t.form.duplicatePart;
  }

  return errors;
};

export const hasErrors = (errors: DraftErrors): boolean => Object.keys(errors).length > 0;

export const toMoment = (date: string, offsetMinutes: number): string => {
  const sign = offsetMinutes < 0 ? '-' : '+';
  const absolute = Math.abs(offsetMinutes);
  const hours = String(Math.floor(absolute / 60)).padStart(2, '0');
  const minutes = String(absolute % 60).padStart(2, '0');

  return `${date}T00:00:00${sign}${hours}:${minutes}`;
};

export const toCreateBody = (
  draft: ResultDraft,
  offsetMinutes: number,
): MaintenanceResultCreate => ({
  targetTypeCode: EQUIPMENT_TARGET,
  targetId: Number(draft.target),
  startedAt: toMoment(draft.startedAt, offsetMinutes),
  resultNote: draft.resultNote.trim(),
  isOutsourced: draft.isOutsourced,
  ...(draft.order === '' ? {} : { maintenanceOrderId: Number(draft.order) }),
  ...(draft.finishedAt === '' ? {} : { finishedAt: toMoment(draft.finishedAt, offsetMinutes) }),
  ...(draft.isOutsourced
    ? { outsourceVendorName: draft.vendorName.trim() }
    : { performedByUserId: Number(draft.performer) }),
  ...(draft.parts.length === 0
    ? {}
    : {
        parts: draft.parts.map((part) => ({
          sparePartId: Number(part.sparePartId),
          partName: part.partName,
          usedQty: Number(part.usedQty),
          ...(part.goodsIssueId === '' ? {} : { goodsIssueId: Number(part.goodsIssueId) }),
        })),
      }),
});
