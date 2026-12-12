import { messages } from '@omf-mes/i18n';

import type { DuplicateCheck } from './duplicate-check';
import type { RouteFormValues } from './types';

const t = messages.approvalRoute;

export type RouteFormMode = 'create' | 'edit';

export const ROUTE_FORM_FIELDS: readonly string[] = [
  'approvalTypeCode',
  'businessUnitId',
  'minValue',
  'maxValue',
];

export type RangeParse =
  { kind: 'empty' } | { kind: 'invalid' } | { kind: 'number'; value: number };

export const parseRangeValue = (raw: string): RangeParse => {
  const text = raw.trim();

  if (text === '') return { kind: 'empty' };

  const value = Number(text);

  return Number.isFinite(value) ? { kind: 'number', value } : { kind: 'invalid' };
};

export const validateRouteForm = (
  values: RouteFormValues,
  mode: RouteFormMode,
): Record<string, string> => {
  const errors: Record<string, string> = {};

  if (mode === 'create' && values.approvalTypeCode.trim() === '') {
    errors.approvalTypeCode = t.validation.approvalTypeRequired;
  }

  const min = parseRangeValue(values.minValue);
  const max = parseRangeValue(values.maxValue);

  if (min.kind === 'invalid') errors.minValue = t.validation.valueNotNumber;
  if (max.kind === 'invalid') errors.maxValue = t.validation.valueNotNumber;

  if (min.kind === 'number' && max.kind === 'number' && max.value < min.value) {
    errors.maxValue = t.validation.maxLessThanMin;
  }

  return errors;
};

export interface SaveGate {
  mode: RouteFormMode;
  values: RouteFormValues;
  approvalTypeOptionCount: number;
  isDirty: boolean;
  duplicate: DuplicateCheck;
}

export const saveBlockedReason = (gate: SaveGate): string | null => {
  if (gate.mode === 'create') {
    if (gate.approvalTypeOptionCount === 0) return t.actionReasons.createPendingCode;
    if (gate.values.approvalTypeCode.trim() === '') return t.actionReasons.createNoType;
  } else if (!gate.isDirty) {
    return t.actionReasons.saveNoChanges;
  }

  return gate.duplicate.kind === 'blocked' ? t.actionReasons.duplicateActive : null;
};

export interface ActivateGate {
  stepCount: number;
  duplicate: DuplicateCheck;
}

export const activateBlockedReason = (gate: ActivateGate): string | null => {
  if (gate.stepCount === 0) return t.actionReasons.activateNoSteps;

  return gate.duplicate.kind === 'blocked' ? t.actionReasons.activateDuplicate : null;
};
