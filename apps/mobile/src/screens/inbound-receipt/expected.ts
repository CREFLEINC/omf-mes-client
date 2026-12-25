import type { components } from '@omf-mes/api-client';

export type ExpectedOrder = components['schemas']['PurchaseOrderListItem'];
export type ExpectedOrderDetail = components['schemas']['PurchaseOrderDetailResponse'];
type ExpectedOrderLine = ExpectedOrderDetail['lines'][number];

export interface SupplierOrders {
  supplierId: number;
  supplierName: string;
  rows: { no: number; order: ExpectedOrder }[];
}

export const supplierOrdersOf = (orders: readonly ExpectedOrder[]): SupplierOrders[] => {
  const groups = new Map<number, ExpectedOrder[]>();

  for (const order of orders) {
    groups.set(order.supplierId, [...(groups.get(order.supplierId) ?? []), order]);
  }

  let no = 0;

  return [...groups].map(([supplierId, grouped]) => ({
    supplierId,
    supplierName: grouped[0]?.supplierName ?? '',
    rows: grouped.map((order) => {
      no += 1;

      return { no, order };
    }),
  }));
};

const remainingQtyOf = (line: ExpectedOrderLine): number =>
  line.cancelledAt === null ? Math.max(0, line.orderedQty - line.receivedQty) : 0;

export interface RemainingItem {
  itemId: number;
  uomId: number;
  remainingQty: number;
}

export const remainingItemsOf = (lines: readonly ExpectedOrderLine[]): RemainingItem[] => {
  const items = new Map<string, RemainingItem>();

  for (const line of [...lines].sort((a, b) => a.lineNo - b.lineNo)) {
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

export const warehouseCodesOf = (lines: readonly ExpectedOrderLine[]): string[] =>
  [
    ...new Set(
      lines.flatMap((line) =>
        remainingQtyOf(line) > 0 && line.erpStorageLocationCode !== null
          ? [line.erpStorageLocationCode]
          : [],
      ),
    ),
  ].sort();

export const shortDueOf = (date: string | null | undefined): string => date?.slice(2) ?? '';
