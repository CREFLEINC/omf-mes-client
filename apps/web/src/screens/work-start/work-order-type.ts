import type { WorkOrder } from './types';

export const EMERGENCY_WORK_ORDER_TYPE_CODE = 'EMERGENCY';

export const isEmergency = (workOrder: WorkOrder): boolean =>
  (workOrder.workOrderTypeCode ?? '').trim() === EMERGENCY_WORK_ORDER_TYPE_CODE;

export const REWORK_WORK_ORDER_TYPE_CODE = 'REWORK';

export const isRework = (workOrder: WorkOrder): boolean =>
  (workOrder.workOrderTypeCode ?? '').trim() === REWORK_WORK_ORDER_TYPE_CODE;
