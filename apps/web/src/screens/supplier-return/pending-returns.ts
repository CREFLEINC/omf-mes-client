import type { SourceLocation } from './on-hand';
import { DISPOSITION_DECISION_SOURCE, type ReturnDisposition } from './return-source';

export interface PendingReturnLine {
  goodsIssueNo: string;
  sourceDocumentTypeCode: string;
  sourceDocumentId: number;
  warehouseId: number;
  lotId: number;
  locationId: number;
  qty: number;
}

export const NO_PENDING_RETURNS: readonly PendingReturnLine[] = [];

const roundQty = (qty: number): number => Number(qty.toFixed(6));

const sumQty = (lines: readonly PendingReturnLine[]): number =>
  roundQty(lines.reduce((sum, line) => sum + line.qty, 0));

export interface LotPending {
  lines: PendingReturnLine[];
  qty: number;
  goodsIssueNos: string[];
}

export const pendingOfLot = (lines: readonly PendingReturnLine[], lotId: number): LotPending => {
  const matched = lines.filter((line) => line.lotId === lotId);

  return {
    lines: matched,
    qty: sumQty(matched),
    goodsIssueNos: [...new Set(matched.map((line) => line.goodsIssueNo))],
  };
};

export const pendingInWarehouse = (
  lines: readonly PendingReturnLine[],
  warehouseId: number | null,
): PendingReturnLine[] => lines.filter((line) => line.warehouseId === warehouseId);

export const withoutPendingStock = (
  sources: readonly SourceLocation[],
  lines: readonly PendingReturnLine[],
): SourceLocation[] =>
  sources
    .map((source) => ({
      locationId: source.locationId,
      qty: roundQty(
        source.qty - sumQty(lines.filter((line) => line.locationId === source.locationId)),
      ),
    }))
    .filter((source) => source.qty > 0);

export const withPendingFollowUp = (
  disposition: ReturnDisposition,
  lines: readonly PendingReturnLine[],
): ReturnDisposition => {
  const pending = sumQty(
    lines.filter(
      (line) =>
        line.sourceDocumentTypeCode === DISPOSITION_DECISION_SOURCE &&
        line.sourceDocumentId === disposition.dispositionDecisionId,
    ),
  );

  return { ...disposition, followUpQty: roundQty(disposition.followUpQty + pending) };
};
