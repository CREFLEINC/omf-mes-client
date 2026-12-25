import type { components } from '@omf-mes/api-client';

type BalanceRow = Pick<
  components['schemas']['InventoryBalance'],
  'warehouseId' | 'warehouseName' | 'onHandQty' | 'availableQty' | 'uomId'
>;

export interface WarehouseStock {
  warehouseId: number;
  warehouseName: string;
  onHandQty: number;
  availableQty: number;
  uomId: number;
}

const added = (left: number, right: number): number => Number((left + right).toFixed(6));

export const warehouseStocksOf = (rows: readonly BalanceRow[]): WarehouseStock[] => {
  const stocks = new Map<number, WarehouseStock>();

  for (const { warehouseId, warehouseName, onHandQty, availableQty, uomId } of rows) {
    if (warehouseId === null || warehouseId === undefined) continue;
    const stock = stocks.get(warehouseId);

    stocks.set(warehouseId, {
      warehouseId,
      warehouseName: warehouseName ?? '',
      onHandQty: added(stock?.onHandQty ?? 0, onHandQty),
      availableQty: added(stock?.availableQty ?? 0, availableQty),
      uomId,
    });
  }

  return [...stocks.values()]
    .filter((stock) => stock.onHandQty !== 0)
    .sort(
      (left, right) =>
        right.availableQty - left.availableQty ||
        right.onHandQty - left.onHandQty ||
        left.warehouseId - right.warehouseId,
    );
};
