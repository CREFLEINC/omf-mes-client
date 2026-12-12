import { messages } from '@omf-mes/i18n';

const t = messages.documentProgress;

export type LedgerRef =
  | { kind: 'none' }
  | { kind: 'pair'; transactionNo: string; businessDate: string }
  | { kind: 'incomplete'; transactionNo: string | null; businessDate: string | null };

const readValue = (raw: string | null | undefined): string | null =>
  raw === null || raw === undefined || raw === '' ? null : raw;

export const readLedgerRef = (step: {
  inventoryTransactionNo?: string | null;
  businessDate?: string | null;
}): LedgerRef => {
  const transactionNo = readValue(step.inventoryTransactionNo);
  const businessDate = readValue(step.businessDate);

  if (transactionNo !== null && businessDate !== null) {
    return { kind: 'pair', transactionNo, businessDate };
  }

  if (transactionNo === null && businessDate === null) return { kind: 'none' };

  return { kind: 'incomplete', transactionNo, businessDate };
};

export const describeLedgerRef = (ref: LedgerRef): string => {
  switch (ref.kind) {
    case 'pair':
      return t.ledger.pair(ref.transactionNo, ref.businessDate);
    case 'incomplete':
      return ref.transactionNo === null
        ? t.ledger.noTransactionNo(ref.businessDate ?? '')
        : t.ledger.noBusinessDate(ref.transactionNo);
    case 'none':
      return t.values.empty;
  }
};
