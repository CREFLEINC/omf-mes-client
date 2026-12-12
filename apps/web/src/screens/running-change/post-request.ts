import type { components } from '@omf-mes/api-client';

import { toInputQty, type QtyDraft } from './input-qty';
import type { ScannedPart } from './scan';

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

export interface ReplacementDraft {
  workOrderId: number | null;
  part: ScannedPart | null;
  replacedConsumptionId: number | null;
  qty: QtyDraft;
  changeReasonCode: string | null;
  workSessionId: number | null;
  occurredAt: Date;
}

export const toReplacementConsumption = (
  draft: ReplacementDraft,
): MaterialConsumptionCreate | null => {
  const { workOrderId, part, replacedConsumptionId } = draft;
  if (workOrderId === null || part === null || replacedConsumptionId === null) return null;

  const inputQty = toInputQty(draft.qty);
  if (inputQty === null) return null;

  return {
    workOrderId,
    ...(draft.workSessionId === null ? {} : { workSessionId: draft.workSessionId }),
    itemId: part.itemId,
    lotId: part.lotId,
    replacedConsumptionId,
    inputQty,
    uomId: part.uomId,
    ...(draft.changeReasonCode === null || draft.changeReasonCode === ''
      ? {}
      : { changeReasonCode: draft.changeReasonCode }),
    occurredAt: toOffsetDateTime(draft.occurredAt),
  };
};
