import { useUomOptions } from '../../patterns/material-lot-batch';
import { usePopWorkOrder } from '../../patterns/pop-process-gate';

export const useWorkOrderUom = (workOrderId: number | null): string => {
  const workOrder = usePopWorkOrder(workOrderId).data;
  const uoms = useUomOptions().data;

  return uoms?.find((uom) => uom.uomId === workOrder?.uomId)?.uomCode ?? '';
};
