import type { components } from './generated/api';

export type DemandWorkOrder = components['schemas']['DemandWorkOrder'];

type DemandList = readonly DemandWorkOrder[] | undefined;

export const mergeDemandWorkOrders = (lists: readonly DemandList[]): DemandWorkOrder[] => {
  const merged = new Map<number, DemandWorkOrder>();
  for (const list of lists) {
    for (const workOrder of list ?? []) {
      if (!merged.has(workOrder.workOrderId)) merged.set(workOrder.workOrderId, workOrder);
    }
  }
  return [...merged.values()];
};

export const demandLines = (
  workOrders: DemandList,
): NonNullable<DemandWorkOrder['productionLine']>[] => {
  const lines = (workOrders ?? []).flatMap((workOrder) => workOrder.productionLine ?? []);
  return [...new Map(lines.map((line) => [line.productionLineId, line])).values()];
};

export const demandLineCodes = (workOrders: DemandList): string[] => [
  ...new Set(
    (workOrders ?? []).flatMap((workOrder) =>
      workOrder.productionLine === null ? [] : [workOrder.productionLine.lineCode],
    ),
  ),
];
