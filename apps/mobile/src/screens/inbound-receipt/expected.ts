import type { components } from '@omf-mes/api-client';

export type ExpectedOrder = components['schemas']['PurchaseOrderListItem'];
export type ExpectedOrderDetail = components['schemas']['PurchaseOrderDetailResponse'];
type ExpectedOrderLine = ExpectedOrderDetail['lines'][number];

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

const remainingQtyOf = (line: ExpectedOrderLine): number =>
  line.cancelledAt === null ? Math.max(0, line.orderedQty - line.receivedQty) : 0;

const linesOf = (details: readonly ExpectedOrderDetail[]): ExpectedOrderLine[] =>
  details.flatMap((detail) => [...detail.lines].sort((a, b) => a.lineNo - b.lineNo));

export interface RemainingItem {
  itemId: number;
  uomId: number;
  remainingQty: number;
}

export const remainingItemsOf = (details: readonly ExpectedOrderDetail[]): RemainingItem[] => {
  const items = new Map<string, RemainingItem>();

  for (const line of linesOf(details)) {
    const remainingQty = remainingQtyOf(line);

    if (remainingQty === 0) continue;

    const key = `${String(line.itemId)}/${String(line.uomId)}`;
    const before = items.get(key)?.remainingQty ?? 0;
    items.set(key, {
      itemId: line.itemId,
      uomId: line.uomId,
      remainingQty: before + remainingQty,
    });
  }

  return [...items.values()];
};

export const matchingItemsOf = (
  items: readonly RemainingItem[],
  names: ReadonlyMap<number, { itemCode: string; itemName: string }>,
  term: string,
): RemainingItem[] => {
  const wanted = term.trim().toLowerCase();

  if (wanted === '') return [...items];

  return items.filter(({ itemId }) => {
    const name = names.get(itemId);

    return (
      name !== undefined &&
      (name.itemCode.toLowerCase().includes(wanted) || name.itemName.toLowerCase().includes(wanted))
    );
  });
};

export const warehouseCodesOf = (details: readonly ExpectedOrderDetail[]): string[] =>
  [
    ...new Set(
      linesOf(details).flatMap((line) =>
        remainingQtyOf(line) > 0 && line.erpStorageLocationCode !== null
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
