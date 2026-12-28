import { splitByUnit } from '@omf-mes/domain';

import { tidy } from '../../patterns/package-qty';
import type { Bag } from './bags';
import type { ItemRow } from './item-rows';
import { issuableQtyOf, matchesScannedItem, type PickTarget, type PickingLine } from './picking';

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
}

export const cartSizeOf = (target: Pick<PickTarget, 'cartLoadQty'>): number | null =>
  target.cartLoadQty != null && target.cartLoadQty > 0 ? target.cartLoadQty : null;

const cartCountOf = (qty: number, size: number): number => {
  const split = splitByUnit(qty, size);

  return split === null ? 0 : split.count + (split.rest === null ? 0 : 1);
};

export const cartLoadsOf = (
  rows: readonly ItemRow[],
  lines: readonly PickingLine[],
  alreadyIssued: ReadonlyMap<number, number>,
): CartLoad[] =>
  rows.flatMap((row) => {
    const size = cartSizeOf(row.target);
    if (size === null) return [];

    const waiting = row.lines.reduce((left, line) => left - line.pickedQty, row.picked);
    const loaded = tidy(
      lines
        .filter((line) => matchesScannedItem(row.target, line))
        .reduce((sum, line) => sum + issuableQtyOf(line, [], alreadyIssued), waiting),
    );
    const issued = tidy(row.picked - loaded);
    const capacity = Math.min(size, tidy(row.planned - issued));
    const wholeCartsIssued = tidy(issued % size) === 0;

    return [
      {
        key: row.key,
        target: row.target,
        size,
        loaded,
        capacity,
        room: Math.max(0, tidy(capacity - loaded)),
        order:
          wholeCartsIssued && issued < row.planned
            ? { number: Math.round(issued / size) + 1, total: cartCountOf(row.planned, size) }
            : null,
        remaining: row.remaining,
        remainingCarts: cartCountOf(row.remaining, size),
        pickable: tidy(row.remaining - row.noStock),
      },
    ];
  });

export interface OverloadedCart {
  cart: CartLoad;
  qty: number;
}

export const overloadedCartsOf = (
  carts: readonly CartLoad[],
  scannedBags: readonly Bag[] | null,
): OverloadedCart[] =>
  carts
    .map((cart) => ({
      cart,
      qty:
        scannedBags === null
          ? cart.loaded
          : tidy(
              scannedBags
                .filter((bag) => matchesScannedItem(cart.target, bag.line))
                .reduce((sum, bag) => sum + bag.qty, 0),
            ),
    }))
    .filter(({ cart, qty }) => qty > cart.size);
