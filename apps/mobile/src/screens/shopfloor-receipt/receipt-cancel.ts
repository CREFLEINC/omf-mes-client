import type { components } from '@omf-mes/api-client';

import type { GoodsIssue } from '../material-picking/issue-cancel';

export type ShopfloorReceipt = components['schemas']['ShopfloorReceipt'] & {
  cancelledAt?: string | null;
  cancelledByName?: string | null;
  cancelReason?: string | null;
};
export type ShopfloorReceiptLine = components['schemas']['ShopfloorReceiptLine'];

export const isCancelled = (receipt: ShopfloorReceipt): boolean =>
  receipt.statusCode === 'CANCELLED';

export interface ReceivedItem {
  key: string;
  itemCode: string | null;
  itemName: string | null;
  uomId: number;
  lotCount: number;
  qty: number;
  shortQty: number;
}

export const receivedItemsOf = (lines: readonly ShopfloorReceiptLine[]): ReceivedItem[] => {
  const items = new Map<string, ReceivedItem & { lots: Set<number> }>();

  for (const line of lines) {
    const key = `${String(line.itemId)}:${String(line.uomId)}`;
    const item = items.get(key) ?? {
      key,
      itemCode: line.itemCode ?? null,
      itemName: line.itemName ?? null,
      uomId: line.uomId,
      lotCount: 0,
      qty: 0,
      shortQty: 0,
      lots: new Set<number>(),
    };

    if (line.receivedQty > 0) item.lots.add(line.lotId);
    item.lotCount = item.lots.size;
    item.qty += line.receivedQty;
    item.shortQty += Math.max(0, line.varianceQty);
    items.set(key, item);
  }

  return [...items.values()].map(({ lots: _lots, ...item }) => item);
};

const shownItemsOf = (receipt: ShopfloorReceipt): ReceivedItem[] => {
  const items = receivedItemsOf(receipt.lines ?? []);
  const received = items.filter((item) => item.qty > 0);

  return received.length > 0 ? received : items;
};

export interface ReceivedItemRow {
  key: string;
  receipt: ShopfloorReceipt;
  issue: GoodsIssue | undefined;
  item: ReceivedItem;
}

export const receivedItemRowsOf = (
  receipts: readonly ShopfloorReceipt[],
  issues: ReadonlyMap<number, GoodsIssue>,
  term: string,
): ReceivedItemRow[] => {
  const needle = term.trim().toLowerCase();

  return receipts.flatMap((receipt) =>
    shownItemsOf(receipt)
      .filter((item) =>
        [item.itemCode, item.itemName].some((text) => (text ?? '').toLowerCase().includes(needle)),
      )
      .map((item) => ({
        key: `${String(receipt.shopfloorReceiptId)}:${item.key}`,
        receipt,
        issue: issues.get(receipt.goodsIssueId),
        item,
      })),
  );
};
