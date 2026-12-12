import type { components } from '@omf-mes/api-client';

type ProductionOrderResponse = components['schemas']['ProductionOrder'];
type ProductionOrderChangeResponse = components['schemas']['ProductionOrderChange'];
type ChangedFieldResponse = components['schemas']['ProductionOrderChangedField'];
type WorkOrderResponse = components['schemas']['WorkOrder'];

export type ChangedFieldCode = ChangedFieldResponse['field'];

export interface ChangedField {
  field: ChangedFieldCode;
  label: string;
  beforeText: string;
  afterText: string;
  beforeQty: number | null;
}

export interface LastChange {
  receivedAt: string;
  changedFields: ChangedField[];
}

const toChangedField = (data: ChangedFieldResponse): ChangedField => ({
  field: data.field,
  label: data.label,
  beforeText: data.beforeText,
  afterText: data.afterText,
  beforeQty: data.beforeQty ?? null,
});

const toLastChange = (data: ProductionOrderChangeResponse | undefined): LastChange | null =>
  data === undefined
    ? null
    : { receivedAt: data.receivedAt, changedFields: data.changedFields.map(toChangedField) };

export interface ChangeNotification {
  productionOrderId: number;
  productionOrderNo: string;
  itemId: number;
  orderQty: number;
  uomId: number;
  dueDate: string | null;
  statusCode: string;
  acknowledgedAt: string | null;
  lastChange: LastChange | null;
}

export const toChangeNotification = (data: ProductionOrderResponse): ChangeNotification => ({
  productionOrderId: data.productionOrderId,
  productionOrderNo: data.productionOrderNo,
  itemId: data.itemId,
  orderQty: data.orderQty,
  uomId: data.uomId,
  dueDate: data.dueDate ?? null,
  statusCode: data.statusCode,
  acknowledgedAt: data.acknowledgedAt ?? null,
  lastChange: toLastChange(data.lastChange),
});

export const qtyDeltaOf = (field: ChangedField, orderQty: number): number | null =>
  field.field === 'ORDER_QTY' && field.beforeQty !== null ? field.beforeQty - orderQty : null;

export const changedFieldsSummary = (change: LastChange | null): string | null =>
  change === null
    ? null
    : change.changedFields
        .map((field) => `${field.label} ${field.beforeText}→${field.afterText}`)
        .join(' · ');

export interface AffectedWorkOrder {
  workOrderId: number;
  workOrderNo: string;
  orderQty: number;
  statusCode: string;
  producedQty: number | null;
  poMismatch: boolean;
  versionNo: number | null;
}

export const toAffectedWorkOrder = (data: WorkOrderResponse): AffectedWorkOrder => ({
  workOrderId: data.workOrderId,
  workOrderNo: data.workOrderNo,
  orderQty: data.orderQty,
  statusCode: data.statusCode,
  producedQty: data.progress?.goodQty ?? null,
  poMismatch: data.poMismatch ?? false,
  versionNo: data.versionNo ?? null,
});

export const overProducedOf = (
  workOrders: readonly AffectedWorkOrder[],
  changedQty: number,
): AffectedWorkOrder[] =>
  workOrders.filter((one) => one.producedQty !== null && one.producedQty > changedQty);
