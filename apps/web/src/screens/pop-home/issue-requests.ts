import {
  demandLines,
  type PickingOrderForward,
  type PickingReceiptState,
} from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { localName } from '../../patterns/master-name';
import { toPlantDateTimeParts } from '../../patterns/plant-time';

export type PickingOrder = PickingOrderForward;

type ProductionLine = NonNullable<PickingOrder['productionLine']>;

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
  otherItemCount: number;
  itemCount: number;
  pickedItemCount: number | null;
  workOrderNos: string[];
  requestNo: string | null;
  state: IssueRequestState;
  isDone: boolean;
  sourceWarehouseId: number;
  sourceWarehouseName: string;
  receiptState: PickingReceiptState | null;
  issuedAt: string | null;
  receiptLateDays: number;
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

const linesOf = ({ productionLine, demandWorkOrders }: PickingOrder): ProductionLine[] => {
  if (productionLine) return [productionLine];

  return demandLines(demandWorkOrders);
};

export const firstAndMore = (values: readonly string[]): string => {
  const [first = '', ...rest] = values;

  return rest.length === 0 ? first : messages.popChrome.home.issueMore(first, rest.length);
};

export const lineTextOf = ({ lines }: Pick<IssueRequestRow, 'lines'>): string =>
  firstAndMore(lines.map((line) => localName(line.lineName, line.nameVi)));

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
    otherItemCount: Math.max(0, order.itemCount - 1),
    itemCount: order.itemCount,
    pickedItemCount: order.pickedItemCount ?? null,
    workOrderNos: order.workOrderNo ? [order.workOrderNo] : demandNos,
    requestNo: order.issueRequestNo ?? null,
    state: stateOf(order),
    isDone: isDone(order),
    sourceWarehouseId: order.warehouseId,
    sourceWarehouseName: order.warehouseName,
    receiptState: order.receiptStateCode ?? null,
    issuedAt: order.issuedAt ?? null,
    receiptLateDays: order.receiptLateDays ?? 0,
  };
};

export const issueRequestRowsOf = (
  orders: readonly PickingOrder[],
  today: string,
): IssueRequestRow[] =>
  [...orders].sort(byUrgentThenDue).map((order) => issueRequestRowOf(order, today));
