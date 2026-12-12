import type { components } from '@omf-mes/api-client';

type ShopfloorReceiptResponse = components['schemas']['ShopfloorReceipt'];
type ShopfloorReceiptLineResponse = components['schemas']['ShopfloorReceiptLine'];

export type ReceiptLineStatus = 'matched' | 'short' | 'none';

export const toReceiptLineStatus = (line: {
  receivedQty: number;
  varianceQty: number;
}): ReceiptLineStatus => {
  if (line.receivedQty <= 0) return 'none';

  return line.varianceQty > 0 ? 'short' : 'matched';
};

export interface ReceiptLineView {
  shopfloorReceiptLineId: number;
  itemId: number;
  lotId: number;
  lotNo?: string;
  itemCode?: string;
  itemName?: string;
  issuedQty: number;
  receivedQty: number;
  varianceQty: number;
  uomId: number;
  status: ReceiptLineStatus;
  receivedAt?: string;
}

export const toReceiptLineView = (
  line: ShopfloorReceiptLineResponse,
  receivedAt?: string,
): ReceiptLineView => ({
  shopfloorReceiptLineId: line.shopfloorReceiptLineId,
  itemId: line.itemId,
  lotId: line.lotId,
  lotNo: line.lotNo,
  itemCode: line.itemCode,
  itemName: line.itemName,
  issuedQty: line.issuedQty,
  receivedQty: line.receivedQty,
  varianceQty: line.varianceQty,
  uomId: line.uomId,
  status: toReceiptLineStatus(line),
  ...(receivedAt === undefined ? {} : { receivedAt }),
});

export interface ReceiptView {
  shopfloorReceiptId: number;
  shopfloorReceiptNo: string;
  receivedAt: string;
}

export const toReceiptView = (data: ShopfloorReceiptResponse): ReceiptView => ({
  shopfloorReceiptId: data.shopfloorReceiptId,
  shopfloorReceiptNo: data.shopfloorReceiptNo,
  receivedAt: data.receivedAt,
});
