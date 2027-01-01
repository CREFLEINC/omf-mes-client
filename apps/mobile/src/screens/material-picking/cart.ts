import type { components } from '@omf-mes/api-client';
import { splitByUnit } from '@omf-mes/domain';

import { tidy } from '../../patterns/package-qty';
import type { Bag } from './bags';
import type { ItemRow } from './item-rows';
import { matchesScannedItem, type PickTarget, type PickingLine } from './picking';

export type PickedLotCart = components['schemas']['PickedLotCart'];
export type ChangedCart = components['schemas']['ChangedCart'];

export interface CartLoad {
  key: string;
  target: PickTarget;
  size: number;
  loaded: number;
  capacity: number;
  room: number;
  order: { number: number; total: number } | null;
  remaining: number;
  remainingCarts: number;
  pickable: number;
  open: PickedLotCart | null;
}

export const cartSizeOf = (target: Pick<PickTarget, 'cartLoadQty'>): number | null =>
  target.cartLoadQty != null && target.cartLoadQty > 0 ? target.cartLoadQty : null;

const cartCountOf = (qty: number, size: number): number => {
  const split = splitByUnit(qty, size);

  return split === null ? 0 : split.count + (split.rest === null ? 0 : 1);
};

const cartsOnLines = (lines: readonly PickingLine[]): PickedLotCart[] => [
  ...new Map(
    lines
      .flatMap((line) => line.pickedLots ?? [])
      .flatMap(({ cart }) => (cart == null ? [] : [[cart.pickingCartId, cart] as const])),
  ).values(),
];

const issuedCartIdsOf = (lines: readonly PickingLine[]): ReadonlySet<number> =>
  new Set(
    lines
      .flatMap((line) => line.pickedLots ?? [])
      .flatMap(({ cart, issuedQty }) =>
        cart == null || issuedQty <= 0 ? [] : [cart.pickingCartId],
      ),
  );

export const isPartlyLoaded = (cart: PickedLotCart): boolean => cart.qty < cart.cartLoadQty;

export const cartLoadsOf = (rows: readonly ItemRow[], lines: readonly PickingLine[]): CartLoad[] =>
  rows.flatMap((row) => {
    const size = cartSizeOf(row.target);
    if (size === null) return [];

    const itemLines = lines.filter((line) => matchesScannedItem(row.target, line));
    const carts = cartsOnLines(itemLines);
    const issued = issuedCartIdsOf(itemLines);
    const partly = carts
      .filter((cart) => !issued.has(cart.pickingCartId) && isPartlyLoaded(cart))
      .sort((left, right) => Number(left.closed) - Number(right.closed) || right.qty - left.qty);
    const [open = null, ...others] = partly;
    const waiting = row.lines.reduce((left, line) => left - line.pickedQty, row.picked);
    const onOpenCarts = tidy((open?.qty ?? 0) + waiting);
    const filledByWaiting = Math.floor(tidy(onOpenCarts / size));
    const loaded = tidy(onOpenCarts - filledByWaiting * size);
    const capacity = Math.min(size, tidy(loaded + row.remaining));
    const filled = carts.length - partly.length + filledByWaiting;
    const left = others.reduce((sum, cart) => sum + cart.qty, loaded + row.remaining);

    return [
      {
        key: row.key,
        target: row.target,
        size,
        loaded,
        capacity,
        room: Math.max(0, tidy(capacity - loaded)),
        order:
          row.remaining > 0
            ? {
                number: filled + 1,
                total: filled + cartCountOf(tidy(left), size),
              }
            : null,
        remaining: row.remaining,
        remainingCarts: cartCountOf(row.remaining, size),
        pickable: tidy(row.remaining - row.noStock),
        open: waiting > 0 ? null : open,
      },
    ];
  });

export const isOutOfStock = (cart: CartLoad): boolean =>
  cart.open !== null && !cart.open.closed && cart.remaining > 0 && cart.pickable <= 0;

export const cartsFilledBy = (cart: CartLoad, qty: number): number => {
  if (qty < cart.room) return 0;
  const next = tidy((qty - cart.room) / cart.size);

  return 1 + (qty >= cart.remaining ? Math.ceil(next) : Math.floor(next));
};

export const cartPartsOf = (cart: Pick<CartLoad, 'room'>, qty: number): number[] =>
  cart.room > 0 && qty > cart.room ? [cart.room, tidy(qty - cart.room)] : [qty];

export const printableCartNosOf = (lines: readonly PickingLine[]): number[] =>
  cartsOnLines(lines).flatMap((cart) => (cart.printable ? [cart.cartNo] : []));

export const relabelOf = (
  waiting: readonly number[],
  changed: readonly ChangedCart[],
  printable: readonly number[],
): { waiting: number[]; due: boolean } => {
  const cartNos = [
    ...waiting,
    ...changed.flatMap(({ newCartNo, qty }) => (qty > 0 ? [newCartNo] : [])),
  ];

  return {
    waiting: cartNos.filter((cartNo) => !printable.includes(cartNo)),
    due: cartNos.some((cartNo) => printable.includes(cartNo)),
  };
};

export interface IssueCart {
  id: number;
  line: PickingLine;
  number: number;
  qty: number;
  bags: Bag[];
}

export const cartKeyOf = (pickingCartId: number): string => `cart:${String(pickingCartId)}`;

export const issueCartsOf = (bags: readonly Bag[]): IssueCart[] => {
  const carts = new Map<number, IssueCart>();

  for (const bag of bags) {
    const { cart } = bag.lot;
    if (cart == null) continue;
    const found = carts.get(cart.pickingCartId);

    if (found === undefined) {
      carts.set(cart.pickingCartId, {
        id: cart.pickingCartId,
        line: bag.line,
        number: cart.cartNo,
        qty: cart.qty,
        bags: [bag],
      });
    } else {
      found.bags.push(bag);
    }
  }

  return [...carts.values()].sort((left, right) => left.number - right.number);
};
