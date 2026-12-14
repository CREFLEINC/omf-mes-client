import { codeValueName } from '../../patterns/master-name';
import type { WorkOrderCloseCodeValue, WorkOrderCloseProductionOrder } from './queries';

export const WORK_ORDER_CLOSE_CODE_GROUPS = {
  status: 'WORK_ORDER_STATUS',
  varianceReason: 'WORK_ORDER_COMPLETION_VARIANCE_REASON',
} as const;

export interface WorkOrderCloseOption {
  value: string;
  label: string;
}

export const toWorkOrderCloseCodeLabel = (
  value: {
    code: string;
    codeName: string;
    nameKo?: string | null;
    nameVi?: string | null;
  },
  groupCode = '',
): string => codeValueName(groupCode, { ...value, codeName: value.codeName.trim() || value.code });

export const toWorkOrderCloseCodeOptions = (
  values: readonly WorkOrderCloseCodeValue[],
): WorkOrderCloseOption[] =>
  values
    .filter((value) => value.isActive)
    .slice()
    .sort((left, right) => left.displayOrder - right.displayOrder)
    .map((value) => ({
      value: value.code,
      label: toWorkOrderCloseCodeLabel(value, WORK_ORDER_CLOSE_CODE_GROUPS.status),
    }));

export const toWorkOrderCloseProductionOrderOptions = (
  orders: readonly WorkOrderCloseProductionOrder[],
): WorkOrderCloseOption[] =>
  orders.map((order) => ({
    value: String(order.productionOrderId),
    label: order.productionOrderNo,
  }));
