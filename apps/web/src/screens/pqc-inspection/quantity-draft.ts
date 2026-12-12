
export const QTY_SCALE = 6;

const QUANTITY_PATTERN = /^(\d+)(?:\.(\d+))?$/;

export const toMicro = (raw: string): bigint | null => {
  const matched = QUANTITY_PATTERN.exec(raw.trim());

  if (matched === null) return null;

  const fraction = matched[2] ?? '';

  if (fraction.length > QTY_SCALE) return null;

  return (
    BigInt(matched[1] ?? '0') * 10n ** BigInt(QTY_SCALE) + BigInt(fraction.padEnd(QTY_SCALE, '0'))
  );
};

export const fromServerQty = (quantity: number): bigint =>
  toMicro(quantity.toFixed(QTY_SCALE)) ?? 0n;

export const toSendableNumber = (raw: string): number =>
  raw.trim() === '' ? 0 : Number(formatMicro(toMicro(raw) ?? 0n));

export const formatMicro = (micro: bigint): string => {
  const sign = micro < 0n ? '-' : '';
  const absolute = micro < 0n ? -micro : micro;
  const unit = 10n ** BigInt(QTY_SCALE);
  const fraction = (absolute % unit).toString().padStart(QTY_SCALE, '0').replace(/0+$/, '');

  return `${sign}${absolute / unit}${fraction === '' ? '' : `.${fraction}`}`;
};

export interface QuantityDraft {
  accepted: string;
  rejected: string;
  held: string;
}

export const EMPTY_QUANTITY_DRAFT: QuantityDraft = { accepted: '', rejected: '', held: '' };

export interface QuantityErrors {
  accepted: boolean;
  rejected: boolean;
  held: boolean;
}

const isQuantityOrEmpty = (raw: string): boolean => raw.trim() === '' || toMicro(raw) !== null;

export const validateQuantities = (draft: QuantityDraft): QuantityErrors => ({
  accepted: !isQuantityOrEmpty(draft.accepted),
  rejected: !isQuantityOrEmpty(draft.rejected),
  held: !isQuantityOrEmpty(draft.held),
});

export const hasQuantityError = (errors: QuantityErrors): boolean =>
  errors.accepted || errors.rejected || errors.held;

const readMicro = (raw: string): bigint => (raw.trim() === '' ? 0n : (toMicro(raw) ?? 0n));

export type QuantityTotals =
  | {
      kind: 'counted';
      sum: bigint;
      inspected: bigint;
      remaining: bigint;
      matches: boolean;
    }
  | { kind: 'uncountable' };

export const toTotals = (draft: QuantityDraft, inspectedQty: number): QuantityTotals => {
  if (hasQuantityError(validateQuantities(draft))) return { kind: 'uncountable' };

  if (inspectedQty <= 0) return { kind: 'uncountable' };

  const sum = readMicro(draft.accepted) + readMicro(draft.rejected) + readMicro(draft.held);
  const inspected = fromServerQty(inspectedQty);

  return {
    kind: 'counted',
    sum,
    inspected,
    remaining: inspected - sum,
    matches: sum === inspected,
  };
};

export const canConfirm = (totals: QuantityTotals): boolean =>
  totals.kind === 'counted' && totals.matches;
