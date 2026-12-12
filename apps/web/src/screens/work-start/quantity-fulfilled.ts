import type { WorkOrder } from './types';

export const isOrderQtyFulfilled = (workOrder: WorkOrder): boolean => {
  const good = workOrder.progress?.goodQty;

  if (good === undefined || workOrder.orderQty <= 0) return false;

  return good >= workOrder.orderQty;
};
