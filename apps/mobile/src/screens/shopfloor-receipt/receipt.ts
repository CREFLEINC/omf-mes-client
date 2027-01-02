import { demandLines, type components } from '@omf-mes/api-client';
import { masterName, messages } from '@omf-mes/i18n';

import { createIdempotencyKey, joinSummary, type OutboxDraft } from '../../patterns/outbox';
import { formatPackQty, withoutSingles, type PackageUnit } from '../../patterns/package-qty';
import { plantToday } from '../../patterns/plant-time';
import { NO_PLACES, type LinePlaces } from './placing';

export type GoodsIssue = components['schemas']['GoodsIssue'];
export type GoodsIssueLine = components['schemas']['GoodsIssueLine'];
export type ShopfloorReceiptCreate = components['schemas']['ShopfloorReceiptCreate'];
export type ShopfloorReceiptLineCreate = components['schemas']['ShopfloorReceiptLineCreate'];

export interface DemandLine {
  name: string;
  more: string;
}

export const demandLineOf = (issue: Pick<GoodsIssue, 'demandWorkOrders'>): DemandLine | null => {
  const [first, ...others] = demandLines(issue.demandWorkOrders ?? []);

  return first === undefined
    ? null
    : {
        name: masterName(first, first.lineName),
        more: others.length === 0 ? '' : messages.shopfloorReceipt.waiting.moreLines(others.length),
      };
};

export const lineNamesOf = (issue: Pick<GoodsIssue, 'demandWorkOrders'>): string[] =>
  demandLines(issue.demandWorkOrders ?? []).flatMap((line) => [
    masterName(line, line.lineName),
    line.lineName,
  ]);

export const lineTextOf = (line: DemandLine): string => `${line.name} ${line.more}`.trim();

export const requestDateOf = (issue: Pick<GoodsIssue, 'issueRequestNo'>): string | null => {
  const found = /-\d{4}(\d{2})(\d{2})-/.exec(issue.issueRequestNo ?? '');

  return found === null ? null : `${found[1] ?? ''}-${found[2] ?? ''}`;
};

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

const receivedBeforeOf = (line: GoodsIssueLine): number => line.receivedQty ?? 0;

const isSettled = (line: GoodsIssueLine): boolean =>
  receivedBeforeOf(line) > 0 && remainingOf(line) === 0;

const countedLinesOf = (lines: readonly GoodsIssueLine[]): GoodsIssueLine[] =>
  lines.filter((line) => receivedBeforeOf(line) > 0 || remainingOf(line) > 0);

export interface LotTally {
  done: number;
  total: number;
}

export const lotTallyOf = (lines: readonly GoodsIssueLine[]): LotTally => ({
  done: lines.filter(isSettled).length,
  total: countedLinesOf(lines).length,
});

export const isSplittable = (issue: Pick<GoodsIssue, 'inTransit'>): boolean =>
  issue.inTransit === true;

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

export const receivedOf = (line: DraftLine): number => Number(line.receivedQty.trim()) || 0;

export const receivedQtyText = (line: DraftLine): string => {
  const trimmed = line.receivedQty.trim();
  const value = Number(trimmed);
  return trimmed === '' || !Number.isFinite(value) ? line.receivedQty : formatPackQty(value);
};

export const varianceOf = (line: DraftLine): number => line.issuedQty - receivedOf(line);

export const isBlank = (line: DraftLine): boolean => line.receivedQty.trim() === '';

export const isShort = (line: DraftLine): boolean =>
  !isBlank(line) && qtyProblemOf(line) === null && varianceOf(line) > 0;

export const shortLinesOf = (lines: readonly DraftLine[]): DraftLine[] => lines.filter(isShort);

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

export interface ReceiptGroup {
  key: string;
  itemId: number;
  uomId: number;
  lines: DraftLine[];
  lotIds: Set<number>;
  receivedBefore: number;
  tally: LotTally;
}

export const receiptGroupsOf = (
  lines: readonly DraftLine[],
  issueLines: readonly GoodsIssueLine[],
): ReceiptGroup[] => {
  const groups = new Map<string, ReceiptGroup>();

  for (const line of countedLinesOf(issueLines)) {
    const key = `${String(line.itemId)}:${String(line.uomId)}`;
    const group = groups.get(key) ?? {
      key,
      itemId: line.itemId,
      uomId: line.uomId,
      lines: [],
      lotIds: new Set<number>(),
      receivedBefore: 0,
      tally: { done: 0, total: 0 },
    };

    group.lotIds.add(line.lotId);
    group.receivedBefore += receivedBeforeOf(line);
    group.tally.total += 1;
    if (isSettled(line)) group.tally.done += 1;
    groups.set(key, group);
  }

  for (const line of lines) {
    groups.get(`${String(line.itemId)}:${String(line.uomId)}`)?.lines.push(line);
  }

  return [...groups.values()];
};

export const groupUnitOf = (
  group: ReceiptGroup,
  packages: ReadonlyMap<number, PackageUnit>,
): PackageUnit | null => {
  const [first, ...rest] = [...group.lotIds].map((lotId) => packages.get(lotId) ?? null);

  return first !== undefined &&
    first !== null &&
    rest.every(
      (unit) => unit?.unitName === first.unitName && unit.qtyPerPackage === first.qtyPerPackage,
    )
    ? withoutSingles(first)
    : null;
};

export const settlesLot = (line: DraftLine): boolean => receivedOf(line) >= line.issuedQty;

export const receivesNothing = (lines: readonly DraftLine[]): boolean =>
  lines.length > 0 && lines.every((line) => !isBlank(line) && receivedOf(line) === 0);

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

export const hasReceived = (line: DraftLine): boolean => receivedOf(line) > 0;

const placeOf = (
  line: DraftLine,
  places: LinePlaces,
): Pick<ShopfloorReceiptLineCreate, 'putawayLocationId' | 'confirmUndesignated'> => {
  const place = places.get(line.goodsIssueLineId);

  if (place === undefined || !hasReceived(line)) return {};

  return {
    putawayLocationId: place.location.locationId,
    ...(place.confirmUndesignated ? { confirmUndesignated: true } : {}),
  };
};

export const toReceiptDraft = (
  issue: Pick<GoodsIssue, 'goodsIssueId' | 'goodsIssueNo'>,
  workOrderId: number | null,
  destinationLocationId: number | null,
  lines: DraftLine[],
  now: Date,
  workerNo: string,
  places: LinePlaces = NO_PLACES,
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
      ...placeOf(line, places),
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

const REASONS_NOT_FOR_RECEIPT: readonly string[] = ['MISPLACED', 'EVAPORATION_LOSS'];
const FIRST_REASON = 'COUNT_ERROR';

export const receiptReasonsOf = <Reason extends { code: string }>(
  reasons: readonly Reason[],
): Reason[] => {
  const offered = reasons.filter(({ code }) => !REASONS_NOT_FOR_RECEIPT.includes(code));

  return [
    ...offered.filter(({ code }) => code === FIRST_REASON),
    ...offered.filter(({ code }) => code !== FIRST_REASON),
  ];
};
