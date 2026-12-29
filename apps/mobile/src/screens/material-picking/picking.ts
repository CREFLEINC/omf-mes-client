import type { LotForward } from '@omf-mes/api-client';
import type { components } from '@omf-mes/api-client';
import { splitByUnit } from '@omf-mes/domain';
import { messages } from '@omf-mes/i18n';

import { createIdempotencyKey, joinSummary, type OutboxDraft } from '../../patterns/outbox';
import {
  packagesToBase,
  tidy,
  wholePackagesOf,
  type EntryUnit,
  type PackageUnit,
} from '../../patterns/package-qty';

export type PickingOrder = components['schemas']['PickingOrder'];
export type PickingLine = components['schemas']['PickingLine'];
export type PickingItem = components['schemas']['PickingItem'];
export type PickPlace = components['schemas']['PickingItemLocation'];
export type PickingLinePick = components['schemas']['PickingLinePick'];
export type GoodsIssueCreate = components['schemas']['GoodsIssueCreate'];
export type GoodsIssueLineUpsert = components['schemas']['GoodsIssueLineUpsert'];

export interface PickTarget extends Pick<
  PickingLine,
  | 'pickingLineId'
  | 'itemId'
  | 'plannedQty'
  | 'pickedQty'
  | 'itemCode'
  | 'itemName'
  | 'held'
  | 'holdReasonCode'
  | 'lotNo'
  | 'locationCode'
  | 'expiryDate'
  | 'manufacturedAt'
  | 'pickSequenceRank'
  | 'requiredQty'
  | 'packageQty'
  | 'cartLoadQty'
> {
  lotId: number | null;
  locationId: number | null;
  uomId: number | null;
  uomCode?: string;
  noStockQty?: number;
  places?: readonly PickPlace[];
}

export const SOURCE_DOCUMENT_TYPE = 'PICKING_ORDER';

export const ISSUE_TYPE = 'ISSUE_TYPE';

export const PRODUCTION_ISSUE_TYPE = 'PRODUCTION';

export const defaultIssueTypeOf = (codes: { code: string }[]): string | null =>
  codes.some((each) => each.code === PRODUCTION_ISSUE_TYPE) ? PRODUCTION_ISSUE_TYPE : null;

export const OPEN_ORDER_STATUS = 'REGISTERED';

export const isOpenOrder = (order: PickingOrder): boolean => order.statusCode === OPEN_ORDER_STATUS;

export interface QueuedPick {
  pickingLineId: number;
  pickedQty: number;
}

const PICK_PATH = /\/logistics\/picking-orders\/(\d+)\/lines\/(\d+):pick$/;

const ITEM_PICK_PATH = /\/logistics\/picking-orders\/(\d+):pick-item$/;

const ISSUE_PATH = '/logistics/goods-issues';

export interface QueuedEntry {
  requiresLineResolution?: boolean;
  pickedItemId?: number;
  path: string;
  body: unknown;
}

export const isItemPickOf = (entry: QueuedEntry, pickingOrderId: number): boolean =>
  Number(ITEM_PICK_PATH.exec(entry.path)?.[1] ?? Number.NaN) === pickingOrderId;

const isPickOf = (entry: QueuedEntry, pickingOrderId: number): boolean =>
  Number(PICK_PATH.exec(entry.path)?.[1] ?? Number.NaN) === pickingOrderId ||
  isItemPickOf(entry, pickingOrderId);

const isIssueOf = (entry: QueuedEntry, pickingOrderId: number): boolean => {
  if (entry.path !== ISSUE_PATH) {
    return false;
  }

  const body = entry.body as {
    sourceDocumentTypeCode?: unknown;
    sourceDocumentId?: unknown;
  } | null;

  return (
    body?.sourceDocumentTypeCode === SOURCE_DOCUMENT_TYPE &&
    body.sourceDocumentId === pickingOrderId
  );
};

export const isOfOrder = (entry: QueuedEntry, pickingOrderId: number): boolean =>
  isPickOf(entry, pickingOrderId) || isIssueOf(entry, pickingOrderId);

export const queuedIssueCountOf = (entries: QueuedEntry[], pickingOrderId: number): number =>
  entries.filter((entry) => isIssueOf(entry, pickingOrderId)).length;

export const queuedPicksOf = (entries: QueuedEntry[], pickingOrderId: number): QueuedPick[] =>
  entries.flatMap((entry) => {
    const matched = PICK_PATH.exec(entry.path);

    if (entry.requiresLineResolution || matched === null || Number(matched[1]) !== pickingOrderId) {
      return [];
    }

    const body = entry.body as { pickedQty?: unknown } | null;
    const qty = typeof body?.pickedQty === 'number' ? body.pickedQty : 0;

    return [{ pickingLineId: Number(matched[2]), pickedQty: qty }];
  });

export type LineProblem = 'held' | 'done';

export const pickedQtyOf = (line: PickTarget, queued: QueuedPick[]): number =>
  queued.filter((each) => each.pickingLineId === line.pickingLineId).at(-1)?.pickedQty ??
  line.pickedQty;

export const queuedQtyOf = (line: PickTarget, queued: QueuedPick[]): number =>
  pickedQtyOf(line, queued) - line.pickedQty;

export const remainingQtyOf = (line: PickTarget, queued: QueuedPick[] = []): number =>
  tidy(line.plannedQty - pickedQtyOf(line, queued));

export const lineProblemOf = (line: PickTarget, queued: QueuedPick[] = []): LineProblem | null => {
  if (line.held === true) {
    return 'held';
  }

  return pickedQtyOf(line, queued) >= line.plannedQty ? 'done' : null;
};

export type QtyProblem = 'notNumber' | 'notPositive' | 'overPlanned';

export const qtyProblemOf = (
  text: string,
  line: PickTarget,
  queued: QueuedPick[] = [],
): QtyProblem | null => {
  const trimmed = text.trim();
  const value = Number(trimmed);

  if (trimmed === '' || !Number.isFinite(value)) {
    return 'notNumber';
  }

  if (value <= 0) {
    return 'notPositive';
  }

  return value > remainingQtyOf(line, queued) ? 'overPlanned' : null;
};

export interface AutoFill {
  qty: string;
  entryUnit: EntryUnit;
}

/** 봉지 스캔 때 수량 칸에 넣을 값 — min(봉지 LOT 재고, 남은 요청)(#2594). 봉지로 딱 떨어지면 봉지 수로 연다. */
export const autoFillOf = (
  stock: number | null,
  remaining: number,
  unit: PackageUnit | null,
): AutoFill | null => {
  if (stock === null) return null;
  const qty = Math.min(stock, remaining);
  if (!(qty > 0)) return null;
  if (unit !== null) {
    const packages = wholePackagesOf(qty, unit);
    if (packages > 0 && packagesToBase(packages, unit) === qty) {
      return { qty: String(packages), entryUnit: 'package' };
    }
  }
  return { qty: String(qty), entryUnit: 'base' };
};

export type EmptyFillReason = 'noStock' | 'lineDone';

/** 스캔했는데 자동 값을 채우지 못한 이유 — 재고가 없거나 남은 요청이 없다. 재고를 모르면 이유도 없다. */
export const emptyFillReasonOf = (
  stock: number | null,
  remaining: number,
): EmptyFillReason | null => {
  if (stock === null) return null;
  if (!(stock > 0)) return 'noStock';
  if (!(remaining > 0)) return 'lineDone';
  return null;
};

export interface SessionBag {
  lotNo: string;
  itemId: number;
  qtyText: string;
}

/**
 * 이번에 찍어 저장한 봉지인가. 줄의 피킹 수량으로는 가르지 않는다 — 봉지 여럿이 든 큰 LOT 은 같은 라벨을 다시 찍어
 * 나머지를 집는다. 「이미 찍은 봉지」 안내는 이 값과 «남은 재고 없음»을 함께 본다(#2594).
 */
export const isBagAlreadyPicked = (lotNo: string, bags: readonly SessionBag[]): boolean =>
  bags.some((bag) => bag.lotNo === lotNo);

/** 대체 LOT 분할로 줄이 갈려도 한 품목의 총 피킹 수량. */
export const itemPickedTotalOf = (
  lines: PickTarget[],
  itemId: number,
  queued: QueuedPick[] = [],
): number =>
  lines
    .filter((line) => line.itemId === itemId)
    .reduce((sum, line) => sum + pickedQtyOf(line, queued), 0);

export const isScannedLotOf = (line: PickingLine, scanned: string): boolean =>
  line.lotNo !== undefined && line.lotNo === scanned;

export const matchesScannedItem = (
  line: PickTarget,
  lot: Pick<LotForward, 'itemId' | 'uomId'>,
): boolean => line.itemId === lot.itemId && (line.uomId === null || line.uomId === lot.uomId);

export const scanTargetOf = (
  lines: PickTarget[],
  lot: LotForward,
  selectedId: number | null,
  queued: QueuedPick[] = [],
): PickTarget | null => {
  const selected = lines.find((line) => line.pickingLineId === selectedId);
  if (selected !== undefined && !matchesScannedItem(selected, lot)) return null;
  const candidates = lines.filter(
    (line) => matchesScannedItem(line, lot) && line.pickedQty < line.plannedQty,
  );
  const firstPickable = (among: PickTarget[]): PickTarget | null =>
    among.find((line) => lineProblemOf(line, queued) === null) ?? among[0] ?? null;
  if (selected?.lotId === lot.lotId) return selected;
  return (
    firstPickable(candidates.filter((line) => line.lotId === lot.lotId)) ??
    selected ??
    firstPickable(candidates)
  );
};

export const isOutOfSequence = (
  line: PickTarget,
  lines: PickTarget[],
  queued: QueuedPick[] = [],
): boolean => {
  const rank = line.pickSequenceRank;

  if (rank === null || rank === undefined) {
    return false;
  }

  return lines.some(
    (each) =>
      each.itemId === line.itemId &&
      lineProblemOf(each, queued) === null &&
      each.pickSequenceRank !== null &&
      each.pickSequenceRank !== undefined &&
      each.pickSequenceRank < rank,
  );
};

export const canPick = (
  line: PickingLine | null,
  scanned: string | null,
  qty: string,
  hasWorker: boolean,
  queued: QueuedPick[] = [],
  lot?: LotForward | null,
): boolean => {
  if (!hasWorker || line === null || scanned === null) {
    return false;
  }

  const alternative = lot != null && lot.lotId !== line.lotId;
  if (
    (alternative ? remainingQtyOf(line, queued) <= 0 : lineProblemOf(line, queued) !== null) ||
    (lot === undefined
      ? !isScannedLotOf(line, scanned)
      : lot === null || lot.lotNo !== scanned || !matchesScannedItem(line, lot))
  ) {
    return false;
  }

  return qtyProblemOf(qty, line, queued) === null;
};

export const issuedTotalsOf = (
  lines: PickingLine[],
  localIssued: ReadonlyMap<number, number>,
  pendingIssues: QueuedEntry[],
  pickingOrderId: number,
): ReadonlyMap<number, number> => {
  const totals = new Map(localIssued);
  for (const line of lines) {
    if (line.issuedQty !== undefined) totals.set(line.pickingLineId, line.issuedQty);
  }
  for (const pending of pendingIssues.filter((entry) => isIssueOf(entry, pickingOrderId))) {
    for (const issued of (pending.body as GoodsIssueCreate).lines) {
      const line = lines.find((each) => each.pickingLineId === issued.pickingLineId);
      // 서버 합계가 없는 이전 API에서는 기존 로컬 차감을 유지한다.
      if (line?.issuedQty !== undefined) {
        totals.set(line.pickingLineId, (totals.get(line.pickingLineId) ?? 0) + issued.issueQty);
      }
    }
  }
  return totals;
};

export const issuableQtyOf = (
  line: PickingLine,
  queued: QueuedPick[] = [],
  alreadyIssued: ReadonlyMap<number, number> = new Map(),
): number => pickedQtyOf(line, queued) - (alreadyIssued.get(line.pickingLineId) ?? 0);

const openSplitQtyOf = (pickedLots: PickingLine['pickedLots'] | undefined): number =>
  (pickedLots ?? [])
    .filter((lot) => lot.splitFromLot !== null)
    .reduce((sum, lot) => sum + lot.qty - lot.issuedQty, 0);

export const unissuedQtyAt = (
  lines: PickingLine[],
  lotId: number,
  locationId: number | null,
  queued: QueuedPick[],
  alreadyIssued: ReadonlyMap<number, number>,
): number =>
  lines
    .filter(
      (line) => line.lotId === lotId && (locationId === null || line.locationId === locationId),
    )
    .reduce(
      (sum, line) =>
        sum + issuableQtyOf(line, queued, alreadyIssued) - openSplitQtyOf(line.pickedLots),
      0,
    );

export const unpickedLineCount = (lines: PickTarget[], queued: QueuedPick[] = []): number =>
  lines.filter((line) => remainingQtyOf(line, queued) > 0).length;

export const hasIssuedAllPicked = (
  lines: PickingLine[],
  alreadyIssued: ReadonlyMap<number, number>,
  queued: QueuedPick[] = [],
): boolean =>
  [...alreadyIssued.values()].some((qty) => qty > 0) &&
  !lines.some((line) => issuableQtyOf(line, queued, alreadyIssued) > 0);

export const canConfirmIssue = (
  order: PickingOrder | null,
  lines: PickingLine[],
  hasWorker: boolean,
  queued: QueuedPick[] = [],
  queuedIssues = 0,
  alreadyIssued: ReadonlyMap<number, number> = new Map(),
): boolean =>
  order !== null &&
  isOpenOrder(order) &&
  hasWorker &&
  queuedIssues === 0 &&
  lines.some((line) => issuableQtyOf(line, queued, alreadyIssued) > 0);

const pad = (value: number): string => String(value).padStart(2, '0');

export const businessDateOf = (now: Date): string =>
  `${String(now.getFullYear())}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

export const pickQtyText = (
  text: string,
  entryUnit: EntryUnit,
  unit: PackageUnit | null,
): string => {
  if (entryUnit !== 'package' || unit === null) {
    return text;
  }

  const count = Number(text.trim());

  return text.trim() === '' || !Number.isFinite(count) ? text : String(packagesToBase(count, unit));
};

export const toPickDraft = (
  order: PickingOrder,
  line: Pick<PickTarget, 'pickingLineId' | 'lotId' | 'lotNo'>,
  qty: string,
  batchId: string,
  now: Date,
  workerNo: string,
  alreadyPickedQty = 0,
  scannedLot: { lotId: number | null; lotNo: string } = {
    lotId: line.lotId,
    lotNo: line.lotNo ?? '',
  },
): OutboxDraft => {
  const occurredAt = now.toISOString();
  const body: PickingLinePick = {
    pickedQty: alreadyPickedQty + Number(qty.trim()),
    expectedPickedQty: alreadyPickedQty,
    lotId: scannedLot.lotId,
    businessDate: businessDateOf(now),
    occurredAt,
  };

  return {
    label: messages.materialPicking.record.picked,
    summary: joinSummary(scannedLot.lotNo, qty),
    workerNo,
    idempotencyKey: createIdempotencyKey(),
    method: 'POST',
    path: `/logistics/picking-orders/${String(order.pickingOrderId)}/lines/${String(line.pickingLineId)}:pick`,
    body,
    ...(scannedLot.lotId !== line.lotId ? { requiresLineResolution: true } : {}),
    batchId,
    occurredAt,
    confirmation: 'pending',
  };
};

export const issuedLinesOf = (draft: OutboxDraft): GoodsIssueLineUpsert[] =>
  (draft.body as GoodsIssueCreate).lines;

export const bundleLabelCountOf = (
  lines: Pick<GoodsIssueLineUpsert, 'itemId' | 'uomId'>[],
): number => new Set(lines.map((line) => `${String(line.itemId)}|${String(line.uomId)}`)).size;

export const toIssueDraft = (
  order: PickingOrder,
  lines: PickingLine[],
  queued: QueuedPick[],
  issueTypeCode: string,
  batchId: string,
  now: Date,
  workerNo: string,
  alreadyIssued: ReadonlyMap<number, number> = new Map(),
  bundled = false,
): OutboxDraft => {
  const occurredAt = now.toISOString();
  const issued: GoodsIssueLineUpsert[] = lines
    .map((line) => ({ line, qty: issuableQtyOf(line, queued, alreadyIssued) }))
    .filter((each) => each.qty > 0)
    .map(({ line, qty }) => ({
      pickingLineId: line.pickingLineId,
      itemId: line.itemId,
      lotId: line.lotId,
      issueQty: qty,
      uomId: line.uomId,
      sourceLocationId: line.locationId,
    }));

  const body: GoodsIssueCreate = {
    issueTypeCode,
    sourceDocumentTypeCode: SOURCE_DOCUMENT_TYPE,
    sourceDocumentId: order.pickingOrderId,
    sourceWarehouseId: order.warehouseId,
    issuedAt: occurredAt,
    sendToErp: true,
    postImmediately: true,
    ...(bundled ? { bundled: true } : {}),
    businessDate: businessDateOf(now),
    occurredAt,
    lines: issued,
  };

  return {
    label: messages.materialPicking.record.issued,
    summary: joinSummary(order.pickingOrderNo, messages.taskFlow.record.count(issued.length)),
    workerNo,
    idempotencyKey: createIdempotencyKey(),
    method: 'POST',
    path: '/logistics/goods-issues',
    body,
    batchId,
    occurredAt,
    confirmation: 'pending',
  };
};

export const bagSplitOf = splitByUnit;

export const packageNotesOf = (
  line: Pick<PickTarget, 'plannedQty' | 'requiredQty' | 'packageQty' | 'cartLoadQty'>,
  lotBag: number | null,
  uom: string,
  format: (qty: number) => string,
): string[] => {
  const notes: string[] = [];
  const carts = line.cartLoadQty == null ? null : splitByUnit(line.plannedQty, line.cartLoadQty);
  if (line.cartLoadQty != null && carts !== null && carts.count > 0) {
    const load = messages.packageFit.cartLoad(
      format(line.cartLoadQty),
      carts.count,
      carts.rest === null ? null : format(carts.rest),
      uom,
    );
    notes.push(
      line.requiredQty == null
        ? messages.packageFit.cartPicking(load)
        : messages.packageFit.cartPickingNeed(load, format(line.requiredQty), uom),
    );
  } else if (line.requiredQty != null && line.packageQty != null) {
    notes.push(messages.packageFit.picking(format(line.packageQty), format(line.requiredQty), uom));
  }
  const split = lotBag === null ? null : bagSplitOf(line.plannedQty, lotBag);
  if (
    lotBag !== null &&
    split !== null &&
    split.count > 0 &&
    line.packageQty != null &&
    lotBag !== line.packageQty
  ) {
    notes.push(
      messages.packageFit.lotBagDiffers(
        format(lotBag),
        split.count,
        split.rest === null ? null : format(split.rest),
        uom,
      ),
    );
  }
  return notes;
};
