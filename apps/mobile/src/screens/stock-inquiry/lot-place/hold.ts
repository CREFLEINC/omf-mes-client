import type { ApiError } from '@omf-mes/api-client';

import type { CodeValue } from '../../../patterns/code-values';
import type { InventoryBalance, LotHold } from './queries';
import type { LotPlace } from './use-lot-place';

export const OTHER_REASON = 'OTHER';
export const REMARKS_MAX = 500;

const QUALITY_TEAM_REASONS: readonly string[] = ['INCOMING_INSPECTION_WAIT', 'CLAIM_RECALL'];
const COMMON_REASONS: readonly string[] = ['DAMAGED', 'WRONG_ITEM'];
const HOLDABLE_STATUSES: readonly string[] = ['NORMAL', 'INSPECTION_PENDING'];

const SERVER_FAULT = 500;

const rankOf = ({ code }: CodeValue): number =>
  COMMON_REASONS.includes(code) ? 0 : code === OTHER_REASON ? 2 : 1;

export const offeredReasonsOf = (codes: readonly CodeValue[]): CodeValue[] =>
  codes
    .filter(({ code }) => !QUALITY_TEAM_REASONS.includes(code))
    .sort((left, right) => rankOf(left) - rankOf(right));

export const isInWarehouse = (
  rows: readonly InventoryBalance[] | null,
  warehouseId: number | null,
): boolean =>
  warehouseId !== null &&
  (rows ?? []).some((row) => row.warehouseId === warehouseId && row.onHandQty > 0);

export const canHold = (
  { found, hold, lifecycleNotice, rows }: LotPlace,
  warehouseId: number | null,
): boolean =>
  found !== null &&
  lifecycleNotice === null &&
  hold.kind === 'known' &&
  hold.holds.length === 0 &&
  HOLDABLE_STATUSES.includes(found.statusCode) &&
  isInWarehouse(rows, warehouseId);

export const ownHoldOf = (
  holds: readonly LotHold[],
  workerNo: string | undefined,
): LotHold | undefined =>
  workerNo === undefined ? undefined : holds.find((hold) => hold.heldWorkerNo === workerNo);

export const isOutcomeUnknown = (error: ApiError): boolean =>
  error.kind === 'network' || (error.status ?? 0) >= SERVER_FAULT;

export type HoldFailure =
  | { kind: 'unknown' | 'alreadyHeld' | 'changed' | 'stateLocked' }
  | { kind: 'refused'; message?: string };

export const holdFailureOf = (error: ApiError): HoldFailure => {
  if (isOutcomeUnknown(error)) return { kind: 'unknown' };
  if (error.kind === 'stateLocked') return { kind: 'stateLocked' };
  if (error.kind === 'conflict') {
    return { kind: error.code === 'DUPLICATE_HOLD' ? 'alreadyHeld' : 'changed' };
  }

  const message = (
    error.kind === 'validation'
      ? error.errors[0]?.message
      : error.kind === 'http'
        ? error.message
        : undefined
  )?.trim();

  return message === undefined || message === ''
    ? { kind: 'refused' }
    : { kind: 'refused', message };
};
