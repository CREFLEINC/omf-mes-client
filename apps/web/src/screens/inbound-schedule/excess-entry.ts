export const EXCESS_TAB_PATH = '/logistics/inbound-excess';

export interface ExcessEntry {
  receiptNo: string | null;
  inboundReceiptLineId: number | null;
  inboundLotId?: number | null;
  purchaseOrderLineId: number | null;
  purchaseOrderId: number | null;
}

const readId = (raw: string | null): number | null => {
  if (raw === null || !/^[1-9]\d{0,15}$/.test(raw)) return null;

  return Number(raw);
};

const readText = (raw: string | null): string | null => {
  const text = raw?.trim() ?? '';

  return text === '' ? null : text;
};

export const readExcessEntry = (params: URLSearchParams): ExcessEntry => ({
  receiptNo: readText(params.get('receipt')),
  inboundReceiptLineId: readId(params.get('receiptLine')),
  inboundLotId: readId(params.get('lot')),
  purchaseOrderLineId: readId(params.get('line')),
  purchaseOrderId: readId(params.get('po')),
});

export const excessTabHref = (entry: Partial<ExcessEntry> = {}): string => {
  const params = new URLSearchParams();
  if (entry.receiptNo != null) params.set('receipt', entry.receiptNo);
  if (entry.inboundReceiptLineId != null) {
    params.set('receiptLine', String(entry.inboundReceiptLineId));
  }
  if (entry.inboundLotId != null) params.set('lot', String(entry.inboundLotId));
  if (entry.purchaseOrderLineId != null) params.set('line', String(entry.purchaseOrderLineId));
  if (entry.purchaseOrderId != null) params.set('po', String(entry.purchaseOrderId));
  const query = params.toString();

  return query === '' ? EXCESS_TAB_PATH : `${EXCESS_TAB_PATH}?${query}`;
};

export const readLegacyExcessEntry = (params: URLSearchParams): ExcessEntry | null => {
  if (params.get('excess') !== '1') return null;

  return {
    receiptNo: readText(params.get('excessReceipt')),
    inboundReceiptLineId: readId(params.get('excessReceiptLine')),
    purchaseOrderLineId: readId(params.get('excessLine')),
    purchaseOrderId: readId(params.get('po')),
  };
};
