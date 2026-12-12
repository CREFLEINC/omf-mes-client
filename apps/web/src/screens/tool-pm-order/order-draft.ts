import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { MOLD_TARGET, PM_DUE_TRIGGER, type MoldView } from './types';

const t = messages.toolPmOrder;

type MaintenanceOrderCreate = components['schemas']['MaintenanceOrderCreate'];

export interface ItemDraft {
  key: string;
  name: string;
}

export interface ToolOrderDraft {
  plannedDate: string;
  assignee: string;
  baseDate: string;
  orderNote: string;
  items: ItemDraft[];
}

export const EMPTY_DRAFT: ToolOrderDraft = {
  plannedDate: '',
  assignee: '',
  baseDate: '',
  orderNote: '',
  items: [],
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

export type DraftErrors = Partial<Record<keyof ToolOrderDraft | 'selection', string>>;

export const validateDraft = (draft: ToolOrderDraft, selectedCount: number): DraftErrors => {
  const errors: DraftErrors = {};

  if (selectedCount === 0) errors.selection = t.form.requiredSelection;
  if (draft.assignee === '') errors.assignee = t.form.requiredAssignee;

  if (draft.plannedDate === '') {
    errors.plannedDate = t.form.requiredPlannedDate;
  } else if (!isCalendarDate(draft.plannedDate)) {
    errors.plannedDate = t.form.invalidPlannedDate;
  }

  if (draft.baseDate !== '' && !isCalendarDate(draft.baseDate)) {
    errors.baseDate = t.form.invalidPlannedDate;
  }

  if (draft.items.length === 0) {
    errors.items = t.form.requiredItem;
  } else if (draft.items.some((item) => item.name.trim() === '')) {
    errors.items = t.form.emptyItemName;
  }

  return errors;
};

export const hasErrors = (errors: DraftErrors): boolean => Object.keys(errors).length > 0;

const optionalText = (value: string): string | undefined => {
  const trimmed = value.trim();

  return trimmed === '' ? undefined : trimmed;
};

export const toCreateBody = (draft: ToolOrderDraft, mold: MoldView): MaintenanceOrderCreate => ({
  targetTypeCode: MOLD_TARGET,
  targetId: mold.moldId,
  plannedDate: draft.plannedDate,
  assigneeUserId: Number(draft.assignee),
  items: draft.items.map((item, index) => ({
    itemName: item.name.trim(),
    sequenceNo: index + 1,
  })),
  triggers: [
    {
      triggerTypeCode: PM_DUE_TRIGGER,
      ...(mold.pmDueAxisCode === null || mold.pmDueAxisCode === undefined
        ? {}
        : { pmDueAxisCode: mold.pmDueAxisCode }),
      shotCountAtDue: mold.currentShotCount,
      ...(mold.guaranteedShotCount === null
        ? {}
        : { guaranteedShotCountAtDue: mold.guaranteedShotCount }),
    },
  ],
  ...(draft.baseDate === '' ? {} : { baseDate: draft.baseDate }),
  ...(optionalText(draft.orderNote) === undefined
    ? {}
    : { orderNote: optionalText(draft.orderNote) }),
});
