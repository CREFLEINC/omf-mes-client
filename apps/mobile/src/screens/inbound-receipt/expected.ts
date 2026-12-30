import {
  materialShortageOf,
  shortagesFirst,
  type components,
  type MaterialShortage,
} from '@omf-mes/api-client';

export type ExpectedOrder = components['schemas']['PurchaseOrderListItem'];
export type RemainingItems = components['schemas']['PurchaseOrderRemainingItems'];

export interface ExpectedOrderNo {
  purchaseOrderId: number;
  purchaseOrderNo: string;
  due: string | null;
}

export interface ExpectedSupplier {
  supplierId: number;
  supplierName: string;
  orders: ExpectedOrderNo[];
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

const LAST = '9999';

const byDue = (a: ExpectedOrderNo, b: ExpectedOrderNo): number =>
  (a.due ?? LAST).localeCompare(b.due ?? LAST) ||
  a.purchaseOrderNo.localeCompare(b.purchaseOrderNo);

export const expectedSuppliersOf = (orders: readonly ExpectedOrder[]): ExpectedSupplier[] => {
  const groups = new Map<number, ExpectedOrder[]>();

  for (const order of orders) {
    groups.set(order.supplierId, [...(groups.get(order.supplierId) ?? []), order]);
  }

  return [...groups].map(([supplierId, grouped]) => ({
    supplierId,
    supplierName: grouped[0]?.supplierName ?? '',
    orders: grouped
      .map(({ purchaseOrderId, purchaseOrderNo, expectedReceiptDate }) => ({
        purchaseOrderId,
        purchaseOrderNo,
        due: expectedReceiptDate ?? null,
      }))
      .sort(byDue),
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

export type RemainingItem = RemainingItems['items'][number] & {
  shortage: MaterialShortage | null;
};

export const remainingItemsOf = ({ items }: Pick<RemainingItems, 'items'>): RemainingItem[] =>
  shortagesFirst(
    items.map((item) => ({ ...item, shortage: materialShortageOf(item) })),
    (item) => item.shortage,
  );

export const itemCountsOf = ({
  purchaseOrders,
}: Pick<RemainingItems, 'purchaseOrders'>): ReadonlyMap<number, number> =>
  new Map(
    purchaseOrders.map(({ purchaseOrderId, remainingItemCount }) => [
      purchaseOrderId,
      remainingItemCount,
    ]),
  );

export const dueRangeOf = (dues: readonly string[]): string[] => {
  const first = dues[0]?.slice(2);
  const last = dues.at(-1)?.slice(2);

  if (first === undefined || last === undefined) return [];

  return first === last ? [first] : [first, `~${last}`];
};
