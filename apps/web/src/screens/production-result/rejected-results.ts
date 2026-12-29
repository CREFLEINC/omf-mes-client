import type { ApiError } from '@omf-mes/api-client';

import type { DefectRowDraft } from './defect-draft';
import type { OutboxEntry } from './outbox';
import type { ProductionResultCreate } from './types';

export const REJECTED_STORAGE_KEY = 'omf-mes.production-result.rejected';

const MAX_REJECTED = 50;

const WORK_TIME_FIELDS = ['occurredAt', 'workSessionId'];

export interface RejectedResult extends OutboxEntry {
  keepsWorkTime: boolean;
}

export const rejectedResultOf = (entry: OutboxEntry, error: ApiError): RejectedResult => ({
  ...entry,
  keepsWorkTime: !(
    error.kind === 'validation' &&
    error.errors.some((item) => item.field !== undefined && WORK_TIME_FIELDS.includes(item.field))
  ),
});

export const withRejected = (
  entries: readonly RejectedResult[],
  added: RejectedResult,
): RejectedResult[] =>
  [...entries.filter((one) => one.idempotencyKey !== added.idempotencyKey), added].slice(
    -MAX_REJECTED,
  );

const targetLotId = (body: ProductionResultCreate): number | undefined =>
  body.lotAllocations?.[0]?.lotId;

const hasLotTarget = (body: ProductionResultCreate): boolean =>
  body.newLot === true || targetLotId(body) !== undefined;

export const rejectedForInput = (
  entries: readonly RejectedResult[],
  workOrderId: number,
  inputLot: { lotId: number | null; takesUnsavedNewLot: boolean } | null,
): RejectedResult[] =>
  entries.filter(({ body }) => {
    if (body.workOrderId !== workOrderId) return false;
    if (!hasLotTarget(body)) return true;
    if (inputLot === null) return false;

    return body.newLot === true
      ? inputLot.takesUnsavedNewLot
      : inputLot.lotId !== null && targetLotId(body) === inputLot.lotId;
  });

export const hasUnsavedLotResult = (
  entries: readonly RejectedResult[],
  workOrderId: number | null,
  lotId: number,
): boolean =>
  entries.some(
    ({ body }) =>
      body.workOrderId === workOrderId && (body.newLot === true || targetLotId(body) === lotId),
  );

export const refilledGoodQty = (
  entries: readonly RejectedResult[],
  filledQty: number,
): string | null => {
  const last = entries.filter(({ body }) => hasLotTarget(body)).at(-1);

  return last === undefined
    ? null
    : String(Number((filledQty + (last.body.goodQty ?? 0)).toFixed(6)));
};

export const enteredGoodQty = (entries: readonly RejectedResult[]): string | null => {
  const last = entries.filter(({ body }) => hasLotTarget(body)).at(-1);

  return last === undefined ? null : (last.enteredGoodQty ?? String(last.body.goodQty));
};

export const withRejectedDefects = (
  rows: readonly DefectRowDraft[],
  entries: readonly RejectedResult[],
): DefectRowDraft[] => {
  const next = [...rows];
  for (const defect of entries.flatMap(({ body }) => body.defects ?? [])) {
    const index = next.findIndex((row) => row.defectCodeId === defect.defectCodeId);
    const row = next[index];
    if (row === undefined) {
      next.push({
        key: `rejected-${String(defect.defectCodeId)}`,
        defectCodeId: defect.defectCodeId,
        qty: String(defect.qty),
      });
    } else {
      next[index] = {
        ...row,
        qty: String(Number(((Number(row.qty) || 0) + defect.qty).toFixed(6))),
      };
    }
  }

  return next;
};

type WorkTime = Pick<
  ProductionResultCreate,
  'occurredAt' | 'workSessionId' | 'equipmentId' | 'moldId'
>;

export const withOriginalWorkTime = (
  body: ProductionResultCreate,
  entries: readonly RejectedResult[],
): ProductionResultCreate => {
  const original = entries.find(
    (one) => one.keepsWorkTime && hasLotTarget(one.body) === hasLotTarget(body),
  )?.body;
  if (original === undefined) return body;

  const { workSessionId: _session, equipmentId: _equipment, moldId: _mold, ...rest } = body;
  const workTime: WorkTime = {
    occurredAt: original.occurredAt,
    ...(original.workSessionId === undefined ? {} : { workSessionId: original.workSessionId }),
    ...(original.equipmentId === undefined ? {} : { equipmentId: original.equipmentId }),
    ...(original.moldId === undefined ? {} : { moldId: original.moldId }),
  };

  return { ...rest, ...workTime };
};
