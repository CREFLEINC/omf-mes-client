import type { ApiError } from '@omf-mes/api-client';

import type {
  FinalCloseAdjustmentPlan,
  WorkOrderCloseAdjustmentBatchCreate,
  WorkOrderFinalClosePreviewMaterial,
} from './queries';

export type PlanRowKind = 'FILL' | 'INPUT_CONFIRM';

export interface PlanRow {
  key: string;
  kind: PlanRowKind;
  itemId: number;
  lotId: number;
  lotNo: string;
  qty: number | null;
  availableQty: number | null;
  stockUnconfirmed: boolean;
  reason: string | null;
}

export interface PlanLeftover {
  itemId: number;
  surplusQty: number;
  lotCount: number;
}

type BatchItem = WorkOrderCloseAdjustmentBatchCreate['items'][number];

export const planRowsOf = (plan: FinalCloseAdjustmentPlan): PlanRow[] => [
  ...plan.fills.map((fill, index): PlanRow => ({
    key: `FILL-${fill.lotId}-${fill.stockUnconfirmed ? 'U' : 'S'}-${index}`,
    kind: 'FILL',
    itemId: fill.itemId,
    lotId: fill.lotId,
    lotNo: fill.lotNo,
    qty: fill.qty,
    availableQty: fill.availableQty,
    stockUnconfirmed: fill.stockUnconfirmed,
    reason: null,
  })),
  ...plan.inputConfirms.map((confirm): PlanRow => ({
    key: `INPUT_CONFIRM-${confirm.lotId}`,
    kind: 'INPUT_CONFIRM',
    itemId: confirm.itemId,
    lotId: confirm.lotId,
    lotNo: confirm.lotNo,
    qty: null,
    availableQty: null,
    stockUnconfirmed: false,
    reason: confirm.reason,
  })),
];

export const hasPlan = (plan: FinalCloseAdjustmentPlan | undefined): boolean =>
  plan !== undefined &&
  (plan.fills.length > 0 || plan.inputConfirms.length > 0 || plan.leftovers.length > 0);

export const defaultCheckedKeysOf = (rows: readonly PlanRow[]): ReadonlySet<string> =>
  new Set(rows.filter((row) => !row.stockUnconfirmed).map((row) => row.key));

export const planSignatureOf = (plan: FinalCloseAdjustmentPlan): string =>
  planRowsOf(plan)
    .map((row) => `${row.key}:${row.qty ?? ''}`)
    .join('|');

const toBatchItem = (row: PlanRow): BatchItem =>
  row.kind === 'FILL'
    ? {
        kind: 'FILL',
        lotId: row.lotId,
        qty: row.qty ?? 0,
        ...(row.stockUnconfirmed ? { stockUnconfirmed: true } : {}),
      }
    : { kind: 'INPUT_CONFIRM', lotId: row.lotId, reason: row.reason ?? '' };

export const checkedRowsOf = (rows: readonly PlanRow[], checked: ReadonlySet<string>): PlanRow[] =>
  rows.filter((row) => checked.has(row.key));

export const batchBodyOf = (rows: readonly PlanRow[]): WorkOrderCloseAdjustmentBatchCreate => ({
  items: rows.map(toBatchItem),
});

const FIELD_INDEX = /^items\[(\d+)\]/;

export const failedIndexOf = (error: ApiError): number | null => {
  if (error.kind === 'http' && typeof error.itemIndex === 'number') return error.itemIndex;
  if (error.kind === 'validation' || error.kind === 'stateLocked') {
    for (const item of error.errors) {
      const match = FIELD_INDEX.exec(item.field ?? '');
      if (match?.[1] !== undefined) return Number(match[1]);
    }
  }
  return null;
};

export const materialOf = (
  materials: readonly WorkOrderFinalClosePreviewMaterial[],
  itemId: number,
): WorkOrderFinalClosePreviewMaterial | undefined =>
  materials.find((material) => material.itemId === itemId);
