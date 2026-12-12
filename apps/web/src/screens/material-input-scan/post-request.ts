import type { components } from '@omf-mes/api-client';

import { toInputQty, type QtyDrafts, readQty } from './input-qty';
import type { ScannedMaterial } from './scan';

type MaterialConsumptionCreate = components['schemas']['MaterialConsumptionCreate'];

const pad = (value: number, length: number): string => String(value).padStart(length, '0');

const offsetText = (at: Date): string => {
  const minutes = -at.getTimezoneOffset();
  const sign = minutes < 0 ? '-' : '+';
  const absolute = Math.abs(minutes);

  return `${sign}${pad(Math.floor(absolute / 60), 2)}:${pad(absolute % 60, 2)}`;
};

export const toOffsetDateTime = (at: Date): string =>
  `${at.getFullYear()}-${pad(at.getMonth() + 1, 2)}-${pad(at.getDate(), 2)}T` +
  `${pad(at.getHours(), 2)}:${pad(at.getMinutes(), 2)}:${pad(at.getSeconds(), 2)}` +
  offsetText(at);

export const toMaterialConsumption = (
  workOrderId: number,
  material: ScannedMaterial,
  drafts: QtyDrafts,
  occurredAt: Date,
  workSessionId: number | null,
): MaterialConsumptionCreate | null => {
  const inputQty = toInputQty(readQty(drafts, material.lotId));
  if (inputQty === null) return null;

  return {
    workOrderId,
    ...(workSessionId === null ? {} : { workSessionId }),
    itemId: material.itemId,
    lotId: material.lotId,
    inputQty,
    uomId: material.uomId,
    occurredAt: toOffsetDateTime(occurredAt),
    ...(material.inputPath === 'LIST' ? { inputPathCode: 'LIST' as const } : {}),
  };
};
