import type { QtyParse } from './line-draft';

export interface VarianceRuleInput {
  isBlind: boolean;
  systemQty: number | null;
  qty: QtyParse;
}

export const isReasonRequired = ({ isBlind, systemQty, qty }: VarianceRuleInput): boolean => {
  if (isBlind) return false;
  if (systemQty === null) return false;
  if (qty.kind !== 'qty') return false;

  return qty.value !== systemQty;
};

export interface VarianceStaleInput {
  savedQty: number;
  counted: boolean;
  qty: QtyParse;
}

export const isVarianceStale = ({ savedQty, counted, qty }: VarianceStaleInput): boolean =>
  counted && qty.kind === 'qty' && qty.value !== savedQty;
