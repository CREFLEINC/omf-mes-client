import { messages } from '@omf-mes/i18n';

export interface IssueFormValue {
  itemId: string;
  orderQty: string;
  dueDate: string;
  remarks: string;
}

export interface IssueFormErrors {
  itemId?: string;
  orderQty?: string;
  dueDate?: string;
  remarks?: string;
}

export const EMPTY_ISSUE_FORM: IssueFormValue = {
  itemId: '',
  orderQty: '',
  dueDate: '',
  remarks: '',
};

const DECIMAL = /^\d{1,12}(\.\d{1,6})?$/;

const LOCAL_DATE = /^\d{4}-\d{2}-\d{2}$/;

const isSelectedId = (value: string): boolean =>
  /^\d+$/.test(value) && Number.isSafeInteger(Number(value)) && Number(value) > 0;

const isValidLocalDate = (value: string): boolean => {
  if (!LOCAL_DATE.test(value)) return false;

  const at = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === value;
};

export const validateIssueForm = (value: IssueFormValue): IssueFormErrors => {
  const t = messages.emergencyWorkOrder.form;
  const errors: IssueFormErrors = {};
  const qty = value.orderQty.trim();
  const due = value.dueDate.trim();

  if (!isSelectedId(value.itemId.trim())) errors.itemId = t.itemRequired;

  if (qty === '') errors.orderQty = t.qtyRequired;
  else if (/^\d+(\.\d+)?$/.test(qty) && !DECIMAL.test(qty)) errors.orderQty = t.qtyTooLong;
  else if (!DECIMAL.test(qty)) errors.orderQty = t.qtyNotNumber;
  else if (Number(qty) <= 0) errors.orderQty = t.qtyNotPositive;

  if (due !== '' && !isValidLocalDate(due)) errors.dueDate = t.dueInvalid;

  if (value.remarks.trim() === '') errors.remarks = t.reasonRequired;

  return errors;
};

export const isIssueInputComplete = (value: IssueFormValue): boolean =>
  Object.keys(validateIssueForm(value)).length === 0;
