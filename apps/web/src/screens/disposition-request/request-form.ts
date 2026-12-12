import { messages } from '@omf-mes/i18n';

import { formatQty, type DispositionRequest } from './types';

export interface RequestFormValue {
  qty: string;
  remarks: string;
}

export const EMPTY_REQUEST_FORM: RequestFormValue = { qty: '', remarks: '' };

export const defaultRequestForm = (quantity: number | null): RequestFormValue => ({
  qty: quantity === null ? '' : String(quantity),
  remarks: '',
});

export interface RequestFormErrors {
  requestedQty?: string;
}

const QUANTITY_PATTERN = /^\d{1,12}(\.\d{1,6})?$/;

export const validateRequestForm = (
  value: RequestFormValue,
  maxQty: number | null,
): RequestFormErrors => {
  const t = messages.dispositionRequest.form;
  const raw = value.qty.trim();

  if (raw === '') return { requestedQty: t.qtyRequired };
  if (!QUANTITY_PATTERN.test(raw)) return { requestedQty: t.qtyNotNumber };

  const qty = Number(raw);
  if (!(qty >= 1)) return { requestedQty: t.qtyTooSmall };
  if (maxQty !== null && qty > maxQty) return { requestedQty: t.qtyExceeds(formatQty(maxQty)) };

  return {};
};

export const hasRequestInput = (value: RequestFormValue, quantity: number | null): boolean =>
  value.qty.trim() !== (quantity === null ? '' : String(quantity)) || value.remarks.trim() !== '';

export const toDispositionRequestBody = (
  value: RequestFormValue,
  maxQty: number | null,
  uomId: number,
): DispositionRequest | undefined => {
  if (validateRequestForm(value, maxQty).requestedQty !== undefined) return undefined;

  const remarks = value.remarks.trim();

  return {
    requestedQty: Number(value.qty.trim()),
    uomId,
    ...(remarks === '' ? {} : { remarks }),
  };
};
