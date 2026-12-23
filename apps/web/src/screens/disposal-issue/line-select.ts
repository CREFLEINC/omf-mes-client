import { messages } from '@omf-mes/i18n';

import type { ReceiptLineView } from './types';

const t = messages.disposalIssue;

export type LineSelectState =
  { kind: 'selectable' } | { kind: 'blocked'; reason: string; isRequested?: boolean };

const isUsableId = (id: number): boolean => Number.isFinite(id) && id > 0;

export const describeLineSelect = (
  line: ReceiptLineView,
  requestedIssueNo: string | null = null,
): LineSelectState => {
  const hasAllValues =
    isUsableId(line.itemId) &&
    isUsableId(line.lotId) &&
    isUsableId(line.uomId) &&
    isUsableId(line.destinationLocationId);

  if (!hasAllValues) return { kind: 'blocked', reason: t.reasons.lineMissingValues };
  if (line.receiptQty <= 0) return { kind: 'blocked', reason: t.reasons.lineQtyNotPositive };

  if (requestedIssueNo !== null) {
    return {
      kind: 'blocked',
      reason: t.reasons.lineAlreadyRequested(requestedIssueNo),
      isRequested: true,
    };
  }

  return { kind: 'selectable' };
};
