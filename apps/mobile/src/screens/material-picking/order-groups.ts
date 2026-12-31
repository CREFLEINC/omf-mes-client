import { demandLines } from '@omf-mes/api-client';
import { masterName } from '@omf-mes/i18n';

import { toPlantParts } from '../../patterns/plant-time';
import type { PickingOrder } from './picking';

export type PlannedShift = NonNullable<PickingOrder['plannedShift']>;

export interface OrderGroup {
  key: string;
  day: string | null;
  shift: PlannedShift | null;
  orders: PickingOrder[];
}

export const NOT_SET = '—';

const lineNameOf = (line: { lineName: string; nameVi: string | null }): string =>
  masterName(line, line.lineName);

export const destinationOf = (order: PickingOrder, toWorkOrder: string): string => {
  if (order.productionLine) return lineNameOf(order.productionLine);
  const [line, ...otherLines] = demandLines(order.demandWorkOrders);
  if (line !== undefined && otherLines.length === 0) return lineNameOf(line);
  if (order.toWarehouse) return order.toWarehouse.warehouseCode;
  if (order.toWarehouse === null && order.workOrderNo) return toWorkOrder;
  return NOT_SET;
};

export interface Product {
  itemCode: string;
  name: string;
}

export const productsOf = (order: PickingOrder): Product[] => {
  const demanded = (order.demandWorkOrders ?? []).flatMap((each) => each.item ?? []);
  const items = demanded.length > 0 ? demanded : order.workOrderItem ? [order.workOrderItem] : [];

  return [
    ...new Map(
      items.map((item) => [
        item.itemId,
        { itemCode: item.itemCode, name: masterName({ nameVi: item.nameVi }, item.itemName) },
      ]),
    ).values(),
  ];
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

export const groupOrdersByDue = (orders: readonly PickingOrder[]): OrderGroup[] => {
  const groups = new Map<string, OrderGroup>();

  for (const order of [...orders].sort(byStart)) {
    const day = dueDayOf(order);
    const shift = order.plannedShift ?? null;
    const key = `${day ?? ''}|${shift === null ? '' : String(shift.shiftId)}`;
    const found = groups.get(key);

    if (found === undefined) {
      groups.set(key, { key, day, shift, orders: [order] });
    } else {
      found.orders.push(order);
    }
  }

  return [...groups.values()].sort(byGroup);
};
