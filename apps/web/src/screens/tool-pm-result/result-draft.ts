import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

const t = messages.toolPmResult;

type MaintenanceResultCreate = components['schemas']['MaintenanceResultCreate'];

export const MOLD_TARGET = 'MOLD';

export interface ToolResultDraft {
  tool: string;
  order: string;
  startedAt: string;
  finishedAt: string;
  resultNote: string;
  performer: string;
  isOutsourced: boolean;
  vendorName: string;
}

export const EMPTY_DRAFT: ToolResultDraft = {
  tool: '',
  order: '',
  startedAt: '',
  finishedAt: '',
  resultNote: '',
  performer: '',
  isOutsourced: false,
  vendorName: '',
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

export type DraftErrors = Partial<Record<keyof ToolResultDraft, string>>;

export const validateDraft = (draft: ToolResultDraft): DraftErrors => {
  const errors: DraftErrors = {};

  if (draft.tool === '') errors.tool = t.form.requiredTool;

  if (draft.startedAt === '') {
    errors.startedAt = t.form.requiredStartedAt;
  } else if (!isCalendarDate(draft.startedAt)) {
    errors.startedAt = t.form.invalidDate;
  }

  if (draft.finishedAt !== '') {
    if (!isCalendarDate(draft.finishedAt)) {
      errors.finishedAt = t.form.invalidDate;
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
  draft: ToolResultDraft,
  offsetMinutes: number,
): MaintenanceResultCreate => ({
  targetTypeCode: MOLD_TARGET,
  targetId: Number(draft.tool),
  startedAt: toMoment(draft.startedAt, offsetMinutes),
  resultNote: draft.resultNote.trim(),
  isOutsourced: draft.isOutsourced,
  ...(draft.order === '' ? {} : { maintenanceOrderId: Number(draft.order) }),
  ...(draft.finishedAt === '' ? {} : { finishedAt: toMoment(draft.finishedAt, offsetMinutes) }),
  ...(draft.isOutsourced
    ? { outsourceVendorName: draft.vendorName.trim() }
    : { performedByUserId: Number(draft.performer) }),
});
