import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { plantToday } from '../../patterns/plant-time';

import { blocksSubmit, type LotReleaseState } from './lot-release';
import { quantityError, toQuantity, type QuantityLimits } from './quantity';
import {
  lineForItem,
  remainingQtyOf,
  type ProductionLotCandidate,
  type ShipmentRequestTarget,
  type ShipmentRequestTargetLine,
} from './types';

export type ShipmentCreateBody = components['schemas']['ShipmentCreate'];
type ShipmentLineCreate = components['schemas']['ShipmentLineCreate'];

export interface LoadingInfoDraft {
  vehicleNo: string;
  driverName: string;
  sealNo: string;
}

export const EMPTY_LOADING_INFO: LoadingInfoDraft = {
  vehicleNo: '',
  driverName: '',
  sealNo: '',
};

export interface ExpeditedShipmentDraft {
  qty: string;
  reason: string;
  loading: LoadingInfoDraft;
}

export const EMPTY_DRAFT: ExpeditedShipmentDraft = {
  qty: '',
  reason: '',
  loading: EMPTY_LOADING_INFO,
};

export const REASON_MAX = 500;

export interface SubmissionInput {
  lot: ProductionLotCandidate | null;
  release: LotReleaseState | null;
  target: ShipmentRequestTarget | null;
  warehouseId: number | null;
  draft: ExpeditedShipmentDraft;
  isSaving: boolean;
}

export const targetLineOf = (input: SubmissionInput): ShipmentRequestTargetLine | null =>
  input.target === null || input.lot === null ? null : lineForItem(input.target, input.lot.itemId);

export const quantityLimitsOf = (input: SubmissionInput): QuantityLimits | null => {
  const line = targetLineOf(input);
  if (input.lot === null || line === null) return null;

  return { lotQty: input.lot.initialQty, remainingQty: remainingQtyOf(line) };
};

export const reasonError = (raw: string): string | undefined => {
  const t = messages.expeditedShipment.reason;
  const value = raw.trim();

  if (value === '') return t.required;
  if (value.length > REASON_MAX) return t.tooLong;

  return undefined;
};

export const submitLockReason = (input: SubmissionInput): string | undefined => {
  const t = messages.expeditedShipment.lock;

  if (input.isSaving) return t.saving;
  if (input.lot === null) return t.selectLot;
  if (blocksSubmit(input.release)) return t.notReleasable;
  if (input.target === null || targetLineOf(input) === null) return t.selectTarget;
  if (quantityError(input.draft.qty, quantityLimitsOf(input)) !== undefined) return t.qty;
  if (reasonError(input.draft.reason) !== undefined) return t.reason;
  if (input.warehouseId === null) return t.warehouse;

  return undefined;
};

const trimmedOrUndefined = (value: string): string | undefined => {
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
};

const pad2 = (value: number): string => String(value).padStart(2, '0');

const toLocalDate = (at: Date): string =>
  `${String(at.getFullYear())}-${pad2(at.getMonth() + 1)}-${pad2(at.getDate())}`;

const toOffsetDateTime = (at: Date): string => {
  const offsetMinutes = -at.getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const absolute = Math.abs(offsetMinutes);
  const local = `${toLocalDate(at)}T${pad2(at.getHours())}:${pad2(at.getMinutes())}:${pad2(at.getSeconds())}`;

  return `${local}${sign}${pad2(Math.floor(absolute / 60))}:${pad2(absolute % 60)}`;
};

export const toShipmentCreateBody = (
  input: SubmissionInput,
  now: Date,
): ShipmentCreateBody | null => {
  if (submitLockReason(input) !== undefined) return null;

  const line = targetLineOf(input);
  const qty = toQuantity(input.draft.qty, quantityLimitsOf(input));

  if (input.lot === null || input.target === null || line === null) return null;
  if (qty === undefined || input.warehouseId === null) return null;

  const lineCreate: ShipmentLineCreate = {
    shipmentRequestLineId: line.shipmentRequestLineId,
    shippedQty: qty,
    uomId: line.uomId,
    allocations: [{ lotId: input.lot.lotId, allocatedQty: qty, uomId: line.uomId }],
  };

  return {
    shipmentRequestId: input.target.shipmentRequestId,
    warehouseId: input.warehouseId,
    ...(trimmedOrUndefined(input.draft.loading.vehicleNo) === undefined
      ? {}
      : { vehicleNo: input.draft.loading.vehicleNo.trim() }),
    ...(trimmedOrUndefined(input.draft.loading.driverName) === undefined
      ? {}
      : { driverName: input.draft.loading.driverName.trim() }),
    ...(trimmedOrUndefined(input.draft.loading.sealNo) === undefined
      ? {}
      : { sealNo: input.draft.loading.sealNo.trim() }),
    expedited: true,
    expediteReason: input.draft.reason.trim(),
    businessDate: plantToday(now),
    occurredAt: toOffsetDateTime(now),
    lines: [lineCreate],
  };
};
