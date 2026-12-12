import type { InventoryBalance } from './queries';

export const byOnHandDesc = (balances: InventoryBalance[]): InventoryBalance[] =>
  [...balances].sort((left, right) => right.onHandQty - left.onHandQty);
