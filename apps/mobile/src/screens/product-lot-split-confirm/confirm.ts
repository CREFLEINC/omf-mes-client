import type { ApiError } from '@omf-mes/api-client';

import type { ProductLotSplit } from './queries';

export type SplitRole = 'parent' | 'child';

export const roleOf = (split: ProductLotSplit, lotNo: string): SplitRole | null =>
  split.parentLot.lotNo === lotNo ? 'parent' : split.childLot.lotNo === lotNo ? 'child' : null;

export const lotOf = (split: ProductLotSplit, role: SplitRole) =>
  role === 'parent' ? split.parentLot : split.childLot;

export const otherRole = (role: SplitRole): SplitRole => (role === 'parent' ? 'child' : 'parent');

export type ConfirmFailure = 'already' | 'wrong' | 'offline' | 'failed';

export const confirmFailureOf = (error: ApiError): ConfirmFailure => {
  if (error.kind === 'network') return 'offline';
  if ((error.kind === 'conflict' || error.kind === 'http') && error.code === 'ALREADY_CONFIRMED') {
    return 'already';
  }
  if (error.kind === 'validation' && error.errors.some((item) => item.code === 'INVALID')) {
    return 'wrong';
  }

  return 'failed';
};
