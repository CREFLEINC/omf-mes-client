import type { PickingItem, PickingOrder } from '../material-picking/picking';
import { receivedKindsOf, type PlaceGroup } from './request-lines';

export type RequestState = 'notReceived' | 'notIssued' | 'done';

export interface RequestTally {
  requested: number;
  sent: number;
  received: number;
  state: RequestState;
  left: number;
}

export const requestTallyOf = (order: PickingOrder): RequestTally => {
  const kinds = receivedKindsOf(order);
  const sent = kinds?.total ?? 0;
  const received = kinds?.done ?? 0;
  const requested = order.itemCount;
  const counts = { requested, sent, received };

  if (received < sent) return { ...counts, state: 'notReceived', left: sent - received };
  const unissued = requested - (order.issuedItemCount ?? requested);
  return unissued > 0
    ? { ...counts, state: 'notIssued', left: unissued }
    : { ...counts, state: 'done', left: 0 };
};

const isMissing = (order: PickingOrder): boolean => requestTallyOf(order).state === 'notReceived';

export const missingFirst = (groups: readonly PlaceGroup[]): PlaceGroup[] =>
  groups
    .map(({ place, orders }) => ({
      place,
      orders: [...orders].sort((a, b) => Number(isMissing(b)) - Number(isMissing(a))),
    }))
    .sort((a, b) => Number(b.orders.some(isMissing)) - Number(a.orders.some(isMissing)));

export const itemStateOf = (item: PickingItem): RequestState => {
  if ((item.inTransitQty ?? 0) > 0) return 'notReceived';
  return (item.issuedQty ?? 0) < item.requestedQty ? 'notIssued' : 'done';
};

const STATE_ORDER: Record<RequestState, number> = { notReceived: 0, notIssued: 1, done: 2 };

export const splitItems = (
  items: readonly PickingItem[],
): { sent: PickingItem[]; unsent: PickingItem[] } => ({
  sent: items
    .filter((item) => (item.issuedQty ?? 0) > 0)
    .sort((a, b) => STATE_ORDER[itemStateOf(a)] - STATE_ORDER[itemStateOf(b)]),
  unsent: items.filter((item) => (item.issuedQty ?? 0) === 0),
});
