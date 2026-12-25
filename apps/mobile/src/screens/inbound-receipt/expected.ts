import type { components } from '@omf-mes/api-client';

export type ExpectedOrder = components['schemas']['PurchaseOrderListItem'];
export type ExpectedLine = components['schemas']['PurchaseOrderLineListItem'];

export interface ExpectedSupplier {
  supplierId: number;
  supplierName: string;
  orders: { purchaseOrderId: number; purchaseOrderNo: string }[];
  dues: string[];
  remaining: { qty: number; uomCode: string } | null;
}

const remainingOf = (orders: readonly ExpectedOrder[]): ExpectedSupplier['remaining'] => {
  const uomCode = orders[0]?.uomCode ?? null;
  let qty = 0;

  for (const order of orders) {
    if (uomCode === null || order.uomCode !== uomCode || order.remainingQtyTotal === null) {
      return null;
    }
    qty += order.remainingQtyTotal;
  }

  return uomCode === null ? null : { qty, uomCode };
};

export const expectedSuppliersOf = (orders: readonly ExpectedOrder[]): ExpectedSupplier[] => {
  const groups = new Map<number, ExpectedOrder[]>();

  for (const order of orders) {
    groups.set(order.supplierId, [...(groups.get(order.supplierId) ?? []), order]);
  }

  return [...groups].map(([supplierId, grouped]) => ({
    supplierId,
    supplierName: grouped[0]?.supplierName ?? '',
    orders: grouped.map(({ purchaseOrderId, purchaseOrderNo }) => ({
      purchaseOrderId,
      purchaseOrderNo,
    })),
    dues: [
      ...new Set(
        grouped.flatMap((order) =>
          order.expectedReceiptDate == null ? [] : [order.expectedReceiptDate],
        ),
      ),
    ].sort(),
    remaining: remainingOf(grouped),
  }));
};

export interface RemainingItem {
  itemId: number;
  itemCode: string;
  itemName: string;
  uomId: number;
  uomCode: string;
  remainingQty: number;
}

export const remainingItemsOf = (lines: readonly ExpectedLine[]): RemainingItem[] => {
  const items = new Map<string, RemainingItem>();

  for (const { itemId, itemCode, itemName, uomId, uomCode, remainingQty } of lines) {
    if (remainingQty <= 0) continue;

    const key = `${String(itemId)}/${String(uomId)}`;
    const before = items.get(key)?.remainingQty ?? 0;
    items.set(key, {
      itemId,
      itemCode,
      itemName,
      uomId,
      uomCode,
      remainingQty: before + remainingQty,
    });
  }

  return [...items.values()];
};

export const matchingItemsOf = (items: readonly RemainingItem[], term: string): RemainingItem[] => {
  const wanted = term.trim().toLowerCase();

  return items.filter(
    ({ itemCode, itemName }) =>
      itemCode.toLowerCase().includes(wanted) || itemName.toLowerCase().includes(wanted),
  );
};

export const warehouseCodesOf = (lines: readonly ExpectedLine[]): string[] =>
  [
    ...new Set(
      lines.flatMap((line) =>
        line.remainingQty > 0 && line.erpStorageLocationCode !== null
          ? [line.erpStorageLocationCode]
          : [],
      ),
    ),
  ].sort();

export const dueRangeOf = (dues: readonly string[]): string[] => {
  const first = dues[0]?.slice(2);
  const last = dues.at(-1)?.slice(2);

  if (first === undefined || last === undefined) return [];

  return first === last ? [first] : [first, `~${last}`];
};
