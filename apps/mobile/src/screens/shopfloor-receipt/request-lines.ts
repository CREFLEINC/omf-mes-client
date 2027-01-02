import { masterName, messages } from '@omf-mes/i18n';

import { groupOrdersByDue } from '../material-picking/order-groups';
import type { PickingOrder } from '../material-picking/picking';
import { demandLineOf, lineTextOf } from './receipt';

const { noLine } = messages.shopfloorReceipt.waiting;

export const lineTextOfOrder = (order: PickingOrder): string => {
  if (order.productionLine) return masterName(order.productionLine, order.productionLine.lineName);

  const line = demandLineOf(order);

  return line === null ? noLine : lineTextOf(line);
};

export const withWarehouse = (code: string | null | undefined, lineText: string): string =>
  `${code ?? ''} ${lineText}`.trim();

export const placeOfOrder = (order: PickingOrder, warehouseCode: string | null): string =>
  withWarehouse(order.toWarehouse?.warehouseCode ?? warehouseCode, lineTextOfOrder(order));

export interface PlaceGroup {
  place: string;
  orders: PickingOrder[];
}

export const groupOrdersByPlace = (
  orders: readonly PickingOrder[],
  warehouseCode: string | null,
): PlaceGroup[] => {
  const groups = new Map<string, PlaceGroup & { hasLine: boolean }>();

  for (const order of groupOrdersByDue(orders).flatMap((group) => group.orders)) {
    const place = placeOfOrder(order, warehouseCode);
    const found = groups.get(place);

    if (found !== undefined) found.orders.push(order);
    else groups.set(place, { place, hasLine: lineTextOfOrder(order) !== noLine, orders: [order] });
  }

  return [...groups.values()].sort(
    (a, b) =>
      Number(b.hasLine) - Number(a.hasLine) ||
      a.place.localeCompare(b.place, undefined, { numeric: true }),
  );
};

export interface ReceivedKinds {
  done: number;
  total: number;
}

export const receivedKindsOf = (order: PickingOrder): ReceivedKinds | null => {
  const sent = order.sentItemCount;
  if (sent !== undefined) return { done: order.sentReceivedItemCount ?? 0, total: sent };

  return order.receivedItemCount === undefined
    ? null
    : { done: order.receivedItemCount, total: order.itemCount };
};
