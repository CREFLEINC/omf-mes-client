import type { components } from '@omf-mes/api-client';

export type ShopfloorReceipt = components['schemas']['ShopfloorReceipt'];
export type ShopfloorReceiptLine = components['schemas']['ShopfloorReceiptLine'];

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

export interface ReceiptLead {
  itemCode: string | null;
  moreItems: number;
  lotCount: number;
}

export const receiptLeadOf = (receipt: ShopfloorReceipt): ReceiptLead => {
  const items = receivedItemsOf(receipt.lines ?? []);
  const received = items.filter((item) => item.qty > 0);
  const shown = received.length > 0 ? received : items;

  return {
    itemCode: shown[0]?.itemCode ?? null,
    moreItems: Math.max(0, shown.length - 1),
    lotCount: shown.reduce((sum, item) => sum + item.lotCount, 0),
  };
};
