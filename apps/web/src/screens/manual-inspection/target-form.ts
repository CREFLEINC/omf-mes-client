import type { ManualInspectionUpdate } from '@omf-mes/api-client';

import { IQC_TYPE, PQC_TYPE, type FoundLot } from './queries';

export interface TargetForm {
  lot: FoundLot | null;
  itemId: number | null;
  processId: number | null;
  workOrderNo: string;
  workOrderId: number | null;
  productionLineId: number | null;
  supplierId: number | null;
  targetQty: string;
}

export const EMPTY_TARGET: TargetForm = {
  lot: null,
  itemId: null,
  processId: null,
  workOrderNo: '',
  workOrderId: null,
  productionLineId: null,
  supplierId: null,
  targetQty: '',
};

export type TargetProblem = 'item' | 'process' | 'qty' | 'workOrder';

export const toPositiveNumber = (raw: string): number | null => {
  const value = Number(raw.trim().replaceAll(',', ''));
  return raw.trim() !== '' && Number.isFinite(value) && value > 0 ? value : null;
};

export const targetProblemOf = (
  inspectionTypeCode: string,
  target: TargetForm,
): TargetProblem | null => {
  if (target.itemId === null) return 'item';
  if (inspectionTypeCode === PQC_TYPE && target.processId === null) return 'process';
  if (
    inspectionTypeCode === PQC_TYPE &&
    target.workOrderNo.trim() !== '' &&
    target.workOrderId === null
  )
    return 'workOrder';
  if (toPositiveNumber(target.targetQty) === null) return 'qty';
  return null;
};

const some = <K extends string>(key: K, value: number | null): Partial<Record<K, number>> =>
  value === null ? {} : ({ [key]: value } as Record<K, number>);

export const targetBodyOf = (
  inspectionTypeCode: string,
  target: TargetForm,
): Pick<
  ManualInspectionUpdate,
  'lotId' | 'supplierId' | 'processId' | 'workOrderId' | 'productionLineId'
> => ({
  ...some('lotId', target.lot?.lotId ?? null),
  ...(inspectionTypeCode === IQC_TYPE ? some('supplierId', target.supplierId) : {}),
  ...(inspectionTypeCode === PQC_TYPE
    ? {
        ...some('processId', target.processId),
        ...some('workOrderId', target.workOrderId),
        ...some('productionLineId', target.productionLineId),
      }
    : {}),
});
