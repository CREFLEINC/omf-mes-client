import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { formatBaseQty } from '../../patterns/package-qty';

const t = messages.iqcInboundLot.transferReplacement;

export type TransferReplacementCandidate =
  components['schemas']['StockTransferReplacementCandidate'];
type ReplacementBody = components['schemas']['StockTransferReplacementReplace'];

export type ReplacementDraft = Readonly<Record<number, string>>;

export interface ReplacementError {
  returnStockTransferId: number | null;
  text: string;
}

const parseQty = (value: string): number => {
  const trimmed = value.replace(/,/g, '').trim();
  return trimmed === '' ? 0 : Number(trimmed);
};

const roundQty = (value: number): number => Number(value.toFixed(6));

export const draftOf = (candidates: readonly TransferReplacementCandidate[]): ReplacementDraft =>
  Object.fromEntries(
    candidates.map((row) => [
      row.returnStockTransferId,
      row.thisTransferQty === 0 ? '' : String(row.thisTransferQty),
    ]),
  );

export const checkDraft = (
  candidates: readonly TransferReplacementCandidate[],
  draft: ReplacementDraft,
  receivedQty: number,
  uomCode: string,
): ReplacementError[] => {
  const errors: ReplacementError[] = [];
  let sum = 0;
  for (const row of candidates) {
    const id = row.returnStockTransferId;
    const no = row.returnStockTransferNo;
    const qty = parseQty(draft[id] ?? '');
    if (!Number.isFinite(qty) || qty < 0) {
      errors.push({ returnStockTransferId: id, text: t.notNumber(no) });
    } else if (qty > row.maxQty) {
      errors.push({
        returnStockTransferId: id,
        text: t.overLimit(no, formatBaseQty(qty, uomCode), formatBaseQty(row.maxQty, uomCode)),
      });
    } else {
      sum = roundQty(sum + qty);
    }
  }
  if (errors.length === 0 && sum > receivedQty) {
    errors.push({
      returnStockTransferId: null,
      text: t.overReceived(formatBaseQty(sum, uomCode), formatBaseQty(receivedQty, uomCode)),
    });
  }
  return errors;
};

// PUT 은 전체 교체라 같은 이동의 다른 품목에 이어진 수량도 함께 보내야 지워지지 않는다.
export const toReplacementBody = (
  all: readonly TransferReplacementCandidate[],
  itemId: number,
  draft: ReplacementDraft,
): ReplacementBody => ({
  replacements: all
    .map((row) => ({
      returnStockTransferId: row.returnStockTransferId,
      qty:
        row.itemId === itemId
          ? parseQty(draft[row.returnStockTransferId] ?? '')
          : row.thisTransferQty,
    }))
    .filter((row) => row.qty > 0),
});
