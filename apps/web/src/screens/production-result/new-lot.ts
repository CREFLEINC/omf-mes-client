import type { WorkOrder } from './types';

export const lotSizeOf = (workOrder: WorkOrder | undefined): number | null => {
  const lotSize = workOrder?.lotSize ?? 0;

  return lotSize > 0 ? lotSize : null;
};
