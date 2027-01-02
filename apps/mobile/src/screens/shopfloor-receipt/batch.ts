import { confirmedCountOf, type ReceiptProgress, type ReceiptTarget } from './progress';
import { hasReceived, isShort, qtyProblemOf } from './receipt';

export type CheckedReceipt = ReceiptProgress & { target: ReceiptTarget };

export const isFullyChecked = (progress: ReceiptProgress): progress is CheckedReceipt =>
  progress.target !== undefined &&
  progress.lines.length > 0 &&
  progress.lines.length === progress.target.lineCount &&
  progress.lines.every(
    (line) => hasReceived(line) && qtyProblemOf(line) === null && !isShort(line),
  );

export interface LeftReceipts {
  unfinished: number;
  short: number;
}

export const leftReceiptsOf = (progresses: readonly ReceiptProgress[]): LeftReceipts => {
  const left = progresses.filter(
    (progress) => confirmedCountOf(progress) > 0 && !isFullyChecked(progress),
  );
  const short = left.filter((progress) => progress.lines.some(isShort)).length;

  return { unfinished: left.length - short, short };
};

export const hasUnplaced = (receipt: CheckedReceipt): boolean => {
  const placed = new Set(receipt.places.map(([lineId]) => lineId));

  return (
    receipt.target.placeable && receipt.lines.some((line) => !placed.has(line.goodsIssueLineId))
  );
};

export interface ReceiptFailure {
  goodsIssueId: number;
  name: string;
  reason: string;
}

export const failureLinesOf = (failures: readonly ReceiptFailure[]): string[] => {
  const namesByReason = new Map<string, string[]>();

  for (const { name, reason } of failures) {
    namesByReason.set(reason, [...(namesByReason.get(reason) ?? []), name]);
  }

  return [...namesByReason].map(([reason, names]) => `${names.join(', ')}: ${reason}`);
};
