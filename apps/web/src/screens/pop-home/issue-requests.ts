import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { localName } from '../../patterns/master-name';
import { toPlantDateTimeParts } from '../../patterns/plant-time';

export interface StockPlace {
  locationId: number;
  locationCode: string;
  locationAlias: string | null;
}

interface LeadItemStock {
  requestedQty?: number;
  uomCode?: string;
  stockLocations?: StockPlace[];
}

type ServedPickingOrder = components['schemas']['PickingOrder'];

export type PickingOrder = Omit<ServedPickingOrder, 'leadItem'> & {
  leadItem: (NonNullable<ServedPickingOrder['leadItem']> & LeadItemStock) | null;
};

type ProductionLine = NonNullable<ServedPickingOrder['productionLine']>;

export type IssueRequestState = 'NO_STOCK' | 'PICKING' | 'WAITING';

export interface IssueRequestRow {
  pickingOrderId: number;
  dueDay: string | null;
  daysLeft: number | null;
  isUrgent: boolean;
  lines: ProductionLine[];
  warehouseCode: string | null;
  itemCode: string | null;
  itemName: string | null;
  requestedQty: number | null;
  uomCode: string | null;
  stockPlaces: StockPlace[] | null;
  otherItemCount: number;
  itemCount: number;
  pickedItemCount: number | null;
  workOrderNos: string[];
  requestNo: string | null;
  state: IssueRequestState;
  isDone: boolean;
}

const DAY_MS = 86_400_000;

const dayNumberOf = (day: string): number => Date.parse(`${day}T00:00:00Z`) / DAY_MS;

const dateOf = (value: string | null | undefined): string | null =>
  toPlantDateTimeParts(value)?.date ?? null;

const dueDayOf = (order: PickingOrder): string | null =>
  dateOf(order.requiredAt) ??
  order.planDate ??
  dateOf(order.plannedStartAt) ??
  order.issueWorkDate ??
  null;

const stateOf = (order: PickingOrder): IssueRequestState => {
  if (order.pickedLotCount > 0) return 'PICKING';
  return order.stockAvailable ? 'WAITING' : 'NO_STOCK';
};

const nullsLast = (a: string | null | undefined, b: string | null | undefined): number => {
  const left = a ?? null;
  const right = b ?? null;
  if (left === right) return 0;
  if (left === null) return 1;
  if (right === null) return -1;
  return left < right ? -1 : 1;
};

const linesOf = ({ productionLine, demandWorkOrders = [] }: PickingOrder): ProductionLine[] => {
  if (productionLine) return [productionLine];

  const lines = demandWorkOrders.flatMap((each) => each.productionLine ?? []);

  return [...new Map(lines.map((line) => [line.productionLineId, line])).values()];
};

export const firstAndMore = (values: readonly string[]): string => {
  const [first = '', ...rest] = values;

  return rest.length === 0 ? first : messages.popChrome.home.issueMore(first, rest.length);
};

export const lineTextOf = ({ lines }: Pick<IssueRequestRow, 'lines'>): string =>
  firstAndMore(lines.map((line) => localName(line.lineName, line.nameVi)));

const leadQtyOf = (order: PickingOrder): Pick<IssueRequestRow, 'requestedQty' | 'uomCode'> => {
  if (order.leadItem?.requestedQty !== undefined) {
    return { requestedQty: order.leadItem.requestedQty, uomCode: order.leadItem.uomCode ?? null };
  }

  return order.itemCount === 1
    ? { requestedQty: order.requestedQty ?? null, uomCode: order.uomCode ?? null }
    : { requestedQty: null, uomCode: null };
};

const isDone = (order: PickingOrder): boolean => order.statusCode === 'POSTED';

const isUrgent = (order: PickingOrder): boolean => order.urgent === true && !isDone(order);

const byUrgentThenDue = (a: PickingOrder, b: PickingOrder): number =>
  Number(isUrgent(b)) - Number(isUrgent(a)) ||
  nullsLast(dueDayOf(a), dueDayOf(b)) ||
  nullsLast(a.requiredAt, b.requiredAt) ||
  nullsLast(a.plannedStartAt, b.plannedStartAt) ||
  nullsLast(a.requestedAt, b.requestedAt) ||
  a.pickingOrderId - b.pickingOrderId;

export const issueRequestRowOf = (order: PickingOrder, today: string): IssueRequestRow => {
  const dueDay = dueDayOf(order);
  const demandNos = (order.demandWorkOrders ?? []).map((each) => each.workOrderNo);

  return {
    pickingOrderId: order.pickingOrderId,
    dueDay,
    daysLeft: dueDay === null ? null : dayNumberOf(dueDay) - dayNumberOf(today),
    isUrgent: isUrgent(order),
    lines: linesOf(order),
    warehouseCode: order.toWarehouse?.warehouseCode ?? null,
    itemCode: order.leadItem?.itemCode ?? null,
    itemName: order.leadItem?.itemName ?? null,
    ...leadQtyOf(order),
    stockPlaces: order.leadItem?.stockLocations ?? null,
    otherItemCount: Math.max(0, order.itemCount - 1),
    itemCount: order.itemCount,
    pickedItemCount: order.pickedItemCount ?? null,
    workOrderNos: order.workOrderNo ? [order.workOrderNo] : demandNos,
    requestNo: order.issueRequestNo ?? null,
    state: stateOf(order),
    isDone: isDone(order),
  };
};

export const issueRequestRowsOf = (
  orders: readonly PickingOrder[],
  today: string,
): IssueRequestRow[] =>
  [...orders].sort(byUrgentThenDue).map((order) => issueRequestRowOf(order, today));
