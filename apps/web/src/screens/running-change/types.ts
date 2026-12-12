import type { components } from '@omf-mes/api-client';

type MaterialConsumption = components['schemas']['MaterialConsumption'];

type MaterialConsumptionResponse = MaterialConsumption;

export interface CurrentInputView {
  materialConsumptionId: number;
  itemId: number;
  lotId: number;
  inputQty: number;
  uomId: number;
  replacedConsumptionId: number | null;
  isFourMChange: boolean;
  occurredAt: string;
}

export const toCurrentInputView = (row: MaterialConsumptionResponse): CurrentInputView => ({
  materialConsumptionId: row.materialConsumptionId,
  itemId: row.itemId,
  lotId: row.lotId,
  inputQty: row.inputQty,
  uomId: row.uomId,
  replacedConsumptionId: row.replacedConsumptionId ?? null,
  isFourMChange: row.fourMChange !== undefined,
  occurredAt: row.occurredAt,
});
