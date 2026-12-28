import type { components, PickingOrderProgress } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import {
  issueRequestRowOf,
  type IssueRequestRow,
  type PickingOrder,
} from '../pop-home/issue-requests';

type PickingItem = components['schemas']['PickingItem'];

export type ListedOrder = PickingOrder & { items?: PickingItem[] };

export const REQUEST_STATES: readonly PickingOrderProgress[] = [
  'ALL',
  'OPEN',
  'NO_STOCK',
  'WAITING',
  'PICKING',
  'DONE',
];

export type RequestItemState = 'DONE' | 'NO_STOCK' | 'PICKING' | 'WAITING';

export interface RequestItemRow {
  key: string;
  request: IssueRequestRow;
  isFirst: boolean;
  state: RequestItemState;
  itemCode: string;
  itemName: string;
  itemSpec: string | null;
  uomCode: string | null;
  requestedQty: number | null;
  pickedQty: number | null;
  remainingQty: number | null;
  places: PickingItem['locations'];
}

const itemStateOf = (item: PickingItem, isRequestDone: boolean): RequestItemState => {
  if (isRequestDone || item.remainingQty <= 0) return 'DONE';
  if (item.noLotLeft) return 'NO_STOCK';

  return item.pickedQty > 0 ? 'PICKING' : 'WAITING';
};

const leadNameOf = ({ itemName, otherItemCount }: IssueRequestRow): string =>
  itemName === null || otherItemCount === 0
    ? (itemName ?? '')
    : messages.popChrome.home.issueMore(itemName, otherItemCount);

const leadRowOf = (order: ListedOrder, request: IssueRequestRow): RequestItemRow => ({
  key: String(order.pickingOrderId),
  request,
  isFirst: true,
  state: request.isDone ? 'DONE' : request.state,
  itemCode: order.leadItem?.itemCode ?? '',
  itemName: leadNameOf(request),
  itemSpec: order.leadItem?.itemSpec ?? null,
  uomCode: order.itemCount === 1 ? (order.uomCode ?? null) : null,
  requestedQty: order.itemCount === 1 ? (order.requestedQty ?? null) : null,
  pickedQty: null,
  remainingQty: null,
  places: [],
});

const matchesItem = (item: PickingItem, itemQ: string): boolean => {
  const needle = itemQ.toLocaleLowerCase();

  return [item.itemCode, item.itemName].some((value) => value.toLocaleLowerCase().includes(needle));
};

export const requestItemRowsOf = (
  order: ListedOrder,
  { today, itemQ }: { today: string; itemQ: string },
): RequestItemRow[] => {
  const request = issueRequestRowOf(order, today);
  const { items = [] } = order;
  if (items.length === 0) return [leadRowOf(order, request)];

  const matched = items.filter((item) => matchesItem(item, itemQ));

  return (matched.length === 0 ? items : matched).map((item, index) => ({
    key: `${String(order.pickingOrderId)}-${String(item.itemId)}`,
    request,
    isFirst: index === 0,
    state: itemStateOf(item, request.isDone),
    itemCode: item.itemCode,
    itemName: item.itemName,
    itemSpec: item.itemSpec ?? null,
    uomCode: item.uomCode,
    requestedQty: item.requestedQty,
    pickedQty: item.pickedQty,
    remainingQty: Math.max(0, item.remainingQty),
    places: request.isDone ? [] : item.locations,
  }));
};
