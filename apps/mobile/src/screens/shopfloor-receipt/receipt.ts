import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { createIdempotencyKey, joinSummary, type OutboxDraft } from '../../patterns/outbox';
import { formatPackQty } from '../../patterns/package-qty';
import { daysSince, plantToday, toPlantParts } from '../../patterns/plant-time';

export type GoodsIssue = components['schemas']['GoodsIssue'];
export type GoodsIssueLine = components['schemas']['GoodsIssueLine'];
export type ShopfloorReceiptCreate = components['schemas']['ShopfloorReceiptCreate'];
export type ShopfloorReceiptLineCreate = components['schemas']['ShopfloorReceiptLineCreate'];

export const RECEIPT_LABEL = messages.shopfloorReceipt.record.received;

export interface DraftLine {
  goodsIssueLineId: number;
  itemId: number;
  lotId: number;
  issuedQty: number;
  uomId: number;
  receivedQty: string;
  reasonCode: string;
}

export type QtyProblem = 'notNumber' | 'negative' | 'overIssued';

export const remainingOf = (line: GoodsIssueLine): number => line.remainingQty ?? line.issueQty;

export const knowsRemaining = (lines: readonly GoodsIssueLine[]): boolean =>
  lines.some((line) => line.remainingQty !== undefined);

export const receivableLinesOf = (lines: readonly GoodsIssueLine[]): GoodsIssueLine[] =>
  lines.filter((line) => remainingOf(line) > 0);

export const isPartlyReceived = (lines: readonly GoodsIssueLine[]): boolean =>
  lines.some((line) => (line.receivedQty ?? 0) > 0);

export const toDraftLines = (lines: readonly GoodsIssueLine[]): DraftLine[] =>
  receivableLinesOf(lines).map((line) => ({
    goodsIssueLineId: line.goodsIssueLineId,
    itemId: line.itemId,
    lotId: line.lotId,
    issuedQty: remainingOf(line),
    uomId: line.uomId,
    receivedQty: String(remainingOf(line)),
    reasonCode: '',
  }));

export const qtyProblemOf = (line: DraftLine): QtyProblem | null => {
  const trimmed = line.receivedQty.trim();

  if (trimmed === '') {
    return null;
  }

  const value = Number(trimmed);

  if (!Number.isFinite(value)) {
    return 'notNumber';
  }

  if (value < 0) {
    return 'negative';
  }

  return value > line.issuedQty ? 'overIssued' : null;
};

const receivedOf = (line: DraftLine): number => Number(line.receivedQty.trim()) || 0;

export const receivedQtyText = (line: DraftLine): string => {
  const trimmed = line.receivedQty.trim();
  const value = Number(trimmed);
  return trimmed === '' || !Number.isFinite(value) ? line.receivedQty : formatPackQty(value);
};

export const varianceOf = (line: DraftLine): number => line.issuedQty - receivedOf(line);

export const isBlank = (line: DraftLine): boolean => line.receivedQty.trim() === '';

export const blankLineNumbers = (lines: DraftLine[]): number[] =>
  lines.flatMap((line, index) => (isBlank(line) ? [index + 1] : []));

export const isShort = (line: DraftLine): boolean =>
  !isBlank(line) && qtyProblemOf(line) === null && varianceOf(line) > 0;

export const shortLinesOf = (lines: readonly DraftLine[]): DraftLine[] => lines.filter(isShort);

export interface WaitingGroup {
  day: string | null;
  daysAgo: number;
  issues: GoodsIssue[];
}

export const groupWaitingByDay = (issues: readonly GoodsIssue[], today: string): WaitingGroup[] => {
  const groups = new Map<string, WaitingGroup>();
  const oldestFirst = [...issues].sort(
    (a, b) => a.issuedAt.localeCompare(b.issuedAt) || a.goodsIssueId - b.goodsIssueId,
  );

  for (const issue of oldestFirst) {
    const day = toPlantParts(issue.issuedAt)?.date ?? null;
    const found = groups.get(day ?? '');

    if (found === undefined) {
      groups.set(day ?? '', {
        day,
        daysAgo: day === null ? 0 : daysSince(day, today),
        issues: [issue],
      });
    } else {
      found.issues.push(issue);
    }
  }

  return [...groups.values()];
};

export const IN_TRANSIT_FROM = 'MATERIAL';
export const IN_TRANSIT_TO = 'PRODUCTION';

export const staysInTransit = (
  sourceTypeCode: string | null | undefined,
  destinationTypeCode: string | null | undefined,
): boolean => sourceTypeCode === IN_TRANSIT_FROM && destinationTypeCode === IN_TRANSIT_TO;

export const needsReason = (line: DraftLine, hasReasonOptions: boolean): boolean =>
  hasReasonOptions && isShort(line) && line.reasonCode === '';

export const bundleLinesOf = <
  Line extends Pick<DraftLine, 'goodsIssueLineId' | 'itemId' | 'uomId'>,
>(
  lines: Line[],
  leadLineId: number,
): Line[] => {
  const lead = lines.find((line) => line.goodsIssueLineId === leadLineId);

  return lead === undefined
    ? []
    : lines.filter((line) => line.itemId === lead.itemId && line.uomId === lead.uomId);
};

export const receivesNothing = (lines: readonly DraftLine[]): boolean =>
  lines.length > 0 && lines.every((line) => !isBlank(line) && receivedOf(line) === 0);

export const receivedTotalText = (lines: DraftLine[]): string =>
  formatPackQty(lines.reduce((sum, line) => sum + receivedOf(line), 0));

export const canConfirm = (
  issue: GoodsIssue | null,
  lines: DraftLine[],
  hasWorker: boolean,
  alreadyReceived: boolean,
  queuedReceipts: number,
  hasReasonOptions: boolean,
  remainder = false,
): boolean => {
  if (issue === null || !hasWorker || alreadyReceived || queuedReceipts > 0) {
    return false;
  }

  if (remainder && receivesNothing(lines)) {
    return false;
  }

  return (
    lines.length > 0 &&
    lines.every(
      (line) =>
        !isBlank(line) && qtyProblemOf(line) === null && !needsReason(line, hasReasonOptions),
    )
  );
};

export const queuedReceiptsFor = (entries: { body?: unknown }[], goodsIssueId: number): number =>
  entries.filter(
    (entry) => (entry.body as { goodsIssueId?: number } | undefined)?.goodsIssueId === goodsIssueId,
  ).length;

export const toReceiptDraft = (
  issue: GoodsIssue,
  workOrderId: number | null,
  destinationLocationId: number | null,
  lines: DraftLine[],
  now: Date,
  workerNo: string,
): OutboxDraft => {
  const body: ShopfloorReceiptCreate = {
    goodsIssueId: issue.goodsIssueId,
    ...(workOrderId === null ? {} : { workOrderId }),
    ...(destinationLocationId === null ? {} : { destinationLocationId }),
    receivedAt: now.toISOString(),
    businessDate: plantToday(now),
    occurredAt: now.toISOString(),
    lines: lines.map((line): ShopfloorReceiptLineCreate => ({
      goodsIssueLineId: line.goodsIssueLineId,
      itemId: line.itemId,
      lotId: line.lotId,
      issuedQty: line.issuedQty,
      receivedQty: receivedOf(line),
      uomId: line.uomId,
      varianceReasonCode: line.reasonCode === '' ? null : line.reasonCode,
    })),
  };

  return {
    label: RECEIPT_LABEL,
    summary: joinSummary(issue.goodsIssueNo, messages.taskFlow.record.count(body.lines.length)),
    workerNo,
    idempotencyKey: createIdempotencyKey(),
    method: 'POST',
    path: '/logistics/shopfloor-receipts',
    body,
    occurredAt: now.toISOString(),
    confirmation: 'pending',
  };
};

export const putawayCountOf = (response: unknown): number => {
  const ids = (response as { shopfloorReceipt?: { putawayTaskIds?: unknown } } | undefined)
    ?.shopfloorReceipt?.putawayTaskIds;
  return Array.isArray(ids) ? ids.length : 0;
};
