import { formatQty, type DispositionRemainingSummary } from './types';

export interface RemainingQty {
  value: number | undefined;
  text: string;
  isSettled: boolean;
}

const snapToDisplay = (value: number): number => {
  const snapped = Number(value.toFixed(6));
  return snapped === 0 ? 0 : snapped;
};

export const toRemainingQty = (summary: DispositionRemainingSummary | undefined): RemainingQty => {
  if (summary === undefined) {
    return { value: undefined, text: formatQty(undefined), isSettled: false };
  }

  const value = snapToDisplay(summary.remainingQty);

  return { value, text: formatQty(value), isSettled: value <= 0 };
};
