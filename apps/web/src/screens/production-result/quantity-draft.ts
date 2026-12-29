import type { ResultDraft, WorkOrder } from './types';

export const GOOD_QTY_MAX_LENGTH = 12;

export const QUICK_ADD_STEPS = [10, 100] as const;

export const parseGoodQty = (buffer: string): number | null => {
  if (buffer === '') return null;

  const value = Number(buffer);

  return Number.isFinite(value) ? value : null;
};

export const addQuickStep = (buffer: string, step: number): string => {
  const next = String((parseGoodQty(buffer) ?? 0) + step);

  return next.length > GOOD_QTY_MAX_LENGTH ? buffer : next;
};

export const remainingQty = (workOrder: WorkOrder | undefined): number | null => {
  if (workOrder?.progress === undefined) return null;

  return workOrder.progress.varianceQty ?? workOrder.orderQty - workOrder.progress.goodQty;
};

export type BlockReason = 'gate' | 'noWorkOrder' | 'noWorker' | 'noLot' | 'emptyQty' | 'zeroQty';

export interface SaveGuard {
  isGateAllowed: boolean;
  hasWorkOrder: boolean;
  hasWorker: boolean;
  hasLot: boolean;
  draft: ResultDraft;
}

export const saveBlockReason = (guard: SaveGuard): BlockReason | null => {
  if (!guard.isGateAllowed) return 'gate';
  if (!guard.hasWorkOrder) return 'noWorkOrder';
  if (!guard.hasWorker) return 'noWorker';
  if (!guard.hasLot) return 'noLot';

  const qty = parseGoodQty(guard.draft.goodQty);
  if (qty === null) return 'emptyQty';
  if (qty <= 0) return 'zeroQty';

  return null;
};

export const canSave = (guard: SaveGuard): boolean => saveBlockReason(guard) === null;

export const exceedsRemaining = (buffer: string, remaining: number | null): boolean => {
  const qty = parseGoodQty(buffer);

  return qty !== null && remaining !== null && qty > remaining;
};

export const formatQty = (value: number): string => value.toLocaleString('ko-KR');

export const quantityInput = (value: string): string => {
  const cleaned = value.replace(/[^\d.]/gu, '');
  const [whole = '', ...fractions] = cleaned.split('.');
  const trimmed = whole.replace(/^0+(?=\d)/u, '');
  const normalized = fractions.length === 0 ? trimmed : `${trimmed}.${fractions.join('')}`;

  return normalized.slice(0, GOOD_QTY_MAX_LENGTH);
};
