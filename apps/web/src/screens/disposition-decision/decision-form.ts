import type { DispositionDecisionCreateForward005 } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import {
  CONCESSION_DISPOSITION,
  RETURN_PLAN_CODES,
  SUPPLIER_RETURN_DISPOSITION,
} from './disposition-codes';

export interface DecisionFormValue {
  dispositionTypeCode: string;
  returnPlanCode: string;
  reason: string;
  sortLotIds: readonly number[];
  goodQty: string;
  defectQty: string;
  validFrom: string;
  validTo: string;
}

export const SORT = 'SORT';
export const CONCESSION = CONCESSION_DISPOSITION;

export interface DecisionFormErrors {
  dispositionTypeCode?: string;
  returnPlanCode?: string;
  decisionQty?: string;
  reason?: string;
  lotIds?: string;
  goodQty?: string;
  defectQty?: string;
  validFrom?: string;
  validTo?: string;
}

export type DecisionCreateBody = DispositionDecisionCreateForward005;

export const EMPTY_DECISION_FORM: DecisionFormValue = {
  dispositionTypeCode: '',
  returnPlanCode: '',
  reason: '',
  sortLotIds: [],
  goodQty: '',
  defectQty: '',
  validFrom: '',
  validTo: '',
};

export const withDispositionType = (
  value: DecisionFormValue,
  code: string,
  today: string,
): DecisionFormValue =>
  code === CONCESSION
    ? {
        ...value,
        dispositionTypeCode: code,
        returnPlanCode: '',
        validFrom: value.validFrom === '' ? today : value.validFrom,
      }
    : { ...value, dispositionTypeCode: code, returnPlanCode: '', validFrom: '', validTo: '' };

export const hasDecisionInput = (value: DecisionFormValue): boolean =>
  Object.values(value).some((field) =>
    typeof field === 'string' ? field.trim() !== '' : field.length > 0,
  );

const DECIMAL = /^\d{1,12}(\.\d{1,6})?$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export interface DecisionFormContext {
  remainingQty: number | undefined;
  lotCount: number;
  returnPlanRequired?: boolean;
}

const returnPlanOf = (value: DecisionFormValue) =>
  RETURN_PLAN_CODES.find((code) => code === value.returnPlanCode);

export const isReturnPlanMissing = (
  value: DecisionFormValue,
  context: Pick<DecisionFormContext, 'returnPlanRequired'>,
): boolean =>
  value.dispositionTypeCode === SUPPLIER_RETURN_DISPOSITION &&
  context.returnPlanRequired === true &&
  returnPlanOf(value) === undefined;

export const sortSelectionError = (
  sortLotIds: readonly number[],
  lotCount: number,
): string | undefined => {
  const t = messages.dispositionDecision.sort;
  if (sortLotIds.length === 0) return t.noneSelected;
  if (sortLotIds.length >= lotCount) return t.allSelected;
  return undefined;
};

const infoQtyError = (raw: string): string | undefined =>
  raw.trim() === '' || DECIMAL.test(raw.trim())
    ? undefined
    : messages.dispositionDecision.sort.qtyInvalid;

export const validateDecisionForm = (
  value: DecisionFormValue,
  context: DecisionFormContext,
): DecisionFormErrors => {
  const t = messages.dispositionDecision.form;
  const errors: DecisionFormErrors = {};

  if (value.dispositionTypeCode === '') errors.dispositionTypeCode = t.dispositionRequired;
  if (value.reason.trim() === '') errors.reason = t.reasonRequired;

  if (isReturnPlanMissing(value, context)) errors.returnPlanCode = t.returnPlanRequired;

  if (value.dispositionTypeCode === SORT) {
    const lotError = sortSelectionError(value.sortLotIds, context.lotCount);
    if (lotError !== undefined) errors.lotIds = lotError;
    const good = infoQtyError(value.goodQty);
    const defect = infoQtyError(value.defectQty);
    if (good !== undefined) errors.goodQty = good;
    if (defect !== undefined) errors.defectQty = defect;
  } else if (value.dispositionTypeCode !== '') {
    if (value.dispositionTypeCode === CONCESSION) {
      const c = messages.dispositionDecision.concession;
      if (!DATE.test(value.validFrom)) errors.validFrom = c.blocked.date;
      else if (
        value.validTo !== '' &&
        (!DATE.test(value.validTo) || value.validTo < value.validFrom)
      ) {
        errors.validTo = c.blocked.date;
      }
    }
    if (context.remainingQty === undefined) errors.decisionQty = t.remainingUnknown;
    else if (context.remainingQty <= 0) errors.decisionQty = t.typeLock.closed;
  }

  return errors;
};

export const toBusinessDate = (now: Date): string => {
  const pad = (n: number): string => String(n).padStart(2, '0');

  return `${String(now.getFullYear())}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

export const hasBlockingError = (errors: DecisionFormErrors): boolean =>
  Object.values(errors).some((message) => message !== undefined);

export const toDecisionCreateBody = (
  value: DecisionFormValue,
  uomId: number,
  context: DecisionFormContext,
): DecisionCreateBody | undefined => {
  if (hasBlockingError(validateDecisionForm(value, context))) return undefined;
  const reason = value.reason.trim();

  if (value.dispositionTypeCode === SORT) {
    const good = value.goodQty.trim();
    const defect = value.defectQty.trim();
    return {
      dispositionTypeCode: 'SORT',
      lotIds: [...value.sortLotIds],
      ...(good === '' ? {} : { goodQty: Number(good) }),
      ...(defect === '' ? {} : { defectQty: Number(defect) }),
      reason,
    };
  }

  if (value.dispositionTypeCode === CONCESSION || context.remainingQty === undefined) {
    return undefined;
  }
  const returnPlanCode =
    value.dispositionTypeCode === SUPPLIER_RETURN_DISPOSITION && context.returnPlanRequired === true
      ? returnPlanOf(value)
      : undefined;
  return {
    dispositionTypeCode: value.dispositionTypeCode as 'REWORK' | 'SCRAP' | 'NORMAL' | 'RETURN',
    ...(returnPlanCode === undefined ? {} : { returnPlanCode }),
    decisionQty: context.remainingQty,
    uomId,
    reason,
  };
};
