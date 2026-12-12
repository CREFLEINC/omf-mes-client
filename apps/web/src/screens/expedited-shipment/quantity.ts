import { messages } from '@omf-mes/i18n';

const DECIMAL = /^\d{1,12}(\.\d{1,6})?$/;

export interface QuantityLimits {
  lotQty: number;
  remainingQty: number;
}

export const formatQty = (value: number): string => String(value);

export const quantityError = (raw: string, limits: QuantityLimits | null): string | undefined => {
  const t = messages.expeditedShipment.qty;
  const value = raw.trim();

  if (value === '') return t.required;
  if (!/^\d/.test(value)) return t.notNumber;
  if (!DECIMAL.test(value)) {
    return /^\d+(\.\d+)?$/.test(value) ? t.tooLong : t.notNumber;
  }

  const parsed = Number(value);
  if (parsed <= 0) return t.tooSmall;

  if (limits === null) return undefined;

  if (parsed > limits.lotQty || parsed > limits.remainingQty) {
    return t.overLimit(formatQty(limits.lotQty), formatQty(limits.remainingQty));
  }

  return undefined;
};

export const toQuantity = (raw: string, limits: QuantityLimits | null): number | undefined =>
  quantityError(raw, limits) === undefined ? Number(raw.trim()) : undefined;
