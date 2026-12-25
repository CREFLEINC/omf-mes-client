import { demandLineCodes } from '@omf-mes/api-client';

import { daysSince, toPlantParts } from '../../patterns/plant-time';
import type { PickingOrder } from './picking';

export type PlannedShift = NonNullable<PickingOrder['plannedShift']>;

export interface OrderGroup {
  key: string;
  day: string | null;
  daysLate: number;
  shift: PlannedShift | null;
  orders: PickingOrder[];
}

const NOT_SET = '—';

export interface DestinationLabels {
  workOrder: string;
  moreLines: (lineCode: string, more: number) => string;
}

export const destinationOf = (order: PickingOrder, labels: DestinationLabels): string => {
  if (order.productionLine) return order.productionLine.lineCode;
  const [lineCode, ...otherLines] = demandLineCodes(order.demandWorkOrders);
  if (lineCode !== undefined) {
    return otherLines.length === 0 ? lineCode : labels.moreLines(lineCode, otherLines.length);
  }
  if (order.toWarehouse) return order.toWarehouse.warehouseCode;
  if (order.toWarehouse === null && order.workOrderNo) return labels.workOrder;
  return NOT_SET;
};

export const dueDayOf = (order: PickingOrder): string | null =>
  toPlantParts(order.requiredAt)?.date ??
  order.planDate ??
  toPlantParts(order.plannedStartAt)?.date ??
  order.issueWorkDate ??
  null;

const nullsLast = (a: string | null | undefined, b: string | null | undefined): number => {
  if (a === b) return 0;
  if (a === null || a === undefined) return 1;
  if (b === null || b === undefined) return -1;
  return a < b ? -1 : 1;
};

const byStart = (a: PickingOrder, b: PickingOrder): number =>
  nullsLast(a.requiredAt, b.requiredAt) ||
  nullsLast(a.plannedStartAt, b.plannedStartAt) ||
  nullsLast(a.requestedAt, b.requestedAt) ||
  a.pickingOrderId - b.pickingOrderId;

const byGroup = (a: OrderGroup, b: OrderGroup): number =>
  nullsLast(a.day, b.day) || nullsLast(a.shift?.startTime, b.shift?.startTime);

export const groupOrdersByDue = (orders: readonly PickingOrder[], today: string): OrderGroup[] => {
  const groups = new Map<string, OrderGroup>();

  for (const order of [...orders].sort(byStart)) {
    const day = dueDayOf(order);
    const shift = order.plannedShift ?? null;
    const key = `${day ?? ''}|${shift === null ? '' : String(shift.shiftId)}`;
    const found = groups.get(key);

    if (found === undefined) {
      const daysLate = day === null ? 0 : daysSince(day, today);
      groups.set(key, { key, day, daysLate, shift, orders: [order] });
    } else {
      found.orders.push(order);
    }
  }

  return [...groups.values()].sort(byGroup);
};
