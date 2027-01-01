import type { components } from '@omf-mes/api-client';
import { splitByUnit } from '@omf-mes/domain';

import { tidy } from '../../patterns/package-qty';
import type { Bag } from './bags';
import type { ItemRow } from './item-rows';
import { matchesScannedItem, type PickTarget, type PickingLine } from './picking';

export type PickedLotCart = components['schemas']['PickedLotCart'];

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

export const cartLoadsOf = (rows: readonly ItemRow[], lines: readonly PickingLine[]): CartLoad[] =>
  rows.flatMap((row) => {
    const size = cartSizeOf(row.target);
    if (size === null) return [];

    const carts = cartsOnLines(lines.filter((line) => matchesScannedItem(row.target, line)));
    const open = carts.find((cart) => !cart.printable) ?? null;
    const waiting = row.lines.reduce((left, line) => left - line.pickedQty, row.picked);
    const onOpenCarts = tidy((open?.qty ?? 0) + waiting);
    const filledByWaiting = Math.floor(tidy(onOpenCarts / size));
    const loaded = tidy(onOpenCarts - filledByWaiting * size);
    const capacity = Math.min(size, tidy(loaded + row.remaining));
    const filled = carts.length - (open === null ? 0 : 1) + filledByWaiting;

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
                total: filled + cartCountOf(tidy(loaded + row.remaining), size),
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
  cart.open !== null && cart.remaining > 0 && cart.pickable <= 0;

export const cartsFilledBy = (cart: CartLoad, qty: number): number => {
  if (qty < cart.room) return 0;
  const next = tidy((qty - cart.room) / cart.size);

  return 1 + (qty >= cart.remaining ? Math.ceil(next) : Math.floor(next));
};

export const cartPartsOf = (cart: Pick<CartLoad, 'room'>, qty: number): number[] =>
  cart.room > 0 && qty > cart.room ? [cart.room, tidy(qty - cart.room)] : [qty];

export interface IssueCart {
  id: number;
  line: PickingLine;
  number: number;
  qty: number;
  bags: Bag[];
}

const CART_KEY = 'cart:';

export const cartKeyOf = (pickingCartId: number): string => `${CART_KEY}${String(pickingCartId)}`;

export const isCartKey = (key: string): boolean => key.startsWith(CART_KEY);

export const keysOfCart = (cart: IssueCart): string[] => [
  cartKeyOf(cart.id),
  ...cart.bags.map((bag) => bag.key),
];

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
