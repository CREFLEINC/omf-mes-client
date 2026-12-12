import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { BREAKDOWN_TRIGGER, EQUIPMENT_TARGET, PM_DUE_TRIGGER, type TriggerDraft } from './types';

const t = messages.maintenanceOrder;

type MaintenanceOrderCreate = components['schemas']['MaintenanceOrderCreate'];

export interface OrderDraft {
  target: string;
  plannedDate: string;
  assignee: string;
  baseDate: string;
  orderNote: string;
  itemIds: string[];
}

export const EMPTY_DRAFT: OrderDraft = {
  target: '',
  plannedDate: '',
  assignee: '',
  baseDate: '',
  orderNote: '',
  itemIds: [],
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

export const derivedTypeLabel = (triggers: readonly TriggerDraft[]): string =>
  triggers.some((trigger) => trigger.triggerTypeCode === BREAKDOWN_TRIGGER)
    ? t.form.corrective
    : t.form.preventive;

export const usesBaseDate = (triggers: readonly TriggerDraft[]): boolean =>
  triggers.length > 0 && !triggers.some((trigger) => trigger.triggerTypeCode === BREAKDOWN_TRIGGER);

export const isSameEquipment = (triggers: readonly TriggerDraft[]): boolean => {
  if (triggers.length === 0) return true;

  const first = triggers[0]?.equipmentId;

  return triggers.every((trigger) => trigger.equipmentId === first);
};

export const lockedEquipmentId = (triggers: readonly TriggerDraft[]): number | null =>
  triggers[0]?.equipmentId ?? null;

export type DraftErrors = Partial<Record<keyof OrderDraft | 'triggers', string>>;

export const validateDraft = (
  draft: OrderDraft,
  triggers: readonly TriggerDraft[],
): DraftErrors => {
  const errors: DraftErrors = {};

  if (draft.target === '') errors.target = t.form.requiredTarget;
  if (draft.assignee === '') errors.assignee = t.form.requiredAssignee;

  if (draft.plannedDate === '') {
    errors.plannedDate = t.form.requiredPlannedDate;
  } else if (!isCalendarDate(draft.plannedDate)) {
    errors.plannedDate = t.form.invalidPlannedDate;
  }

  if (draft.baseDate !== '' && !isCalendarDate(draft.baseDate)) {
    errors.baseDate = t.form.invalidPlannedDate;
  }

  if (triggers.length === 0) {
    errors.triggers = t.form.requiredTrigger;
  } else if (!isSameEquipment(triggers)) {
    errors.triggers = t.form.mixedEquipment;
  }

  if (draft.itemIds.length === 0) errors.itemIds = t.form.requiredItem;

  return errors;
};

export const hasErrors = (errors: DraftErrors): boolean => Object.keys(errors).length > 0;

const optionalText = (value: string): string | undefined => {
  const trimmed = value.trim();

  return trimmed === '' ? undefined : trimmed;
};

export const toCreateBody = (
  draft: OrderDraft,
  triggers: readonly TriggerDraft[],
): MaintenanceOrderCreate => ({
  targetTypeCode: EQUIPMENT_TARGET,
  targetId: Number(draft.target),
  plannedDate: draft.plannedDate,
  assigneeUserId: Number(draft.assignee),
  items: draft.itemIds.map((id, index) => ({
    inspectionItemId: Number(id),
    sequenceNo: index + 1,
  })),
  triggers: triggers.map((trigger) => ({
    triggerTypeCode: trigger.triggerTypeCode,
    /* ⛔ 주기 도래는 가리킬 행이 없어 비운다 — 나머지 둘에서는 반드시 채운다. */
    ...(trigger.triggerTypeCode === PM_DUE_TRIGGER || trigger.sourceId === null
      ? {}
      : { sourceId: trigger.sourceId }),
  })),
  ...(usesBaseDate(triggers) && draft.baseDate !== '' ? { baseDate: draft.baseDate } : {}),
  ...(optionalText(draft.orderNote) === undefined
    ? {}
    : { orderNote: optionalText(draft.orderNote) }),
});
