import type { ProductionLotCandidate } from './types';

export type LotReleaseState =
  | { kind: 'held' }
  | { kind: 'inspection-pending' }
  | { kind: 'unknown-hold' }
  | { kind: 'no-known-block' };

export const INSPECTION_PENDING_CODE = 'INSPECTION_PENDING';

export const lotReleaseState = (
  lot: ProductionLotCandidate | null,
  inspectionPendingCode: string = INSPECTION_PENDING_CODE,
): LotReleaseState | null => {
  if (lot === null) return null;

  if (lot.held === true) return { kind: 'held' };
  if (lot.held === undefined) return { kind: 'unknown-hold' };
  if (lot.statusCode === inspectionPendingCode) return { kind: 'inspection-pending' };

  return { kind: 'no-known-block' };
};

export const blocksSubmit = (state: LotReleaseState | null): boolean =>
  state !== null && (state.kind === 'held' || state.kind === 'inspection-pending');
