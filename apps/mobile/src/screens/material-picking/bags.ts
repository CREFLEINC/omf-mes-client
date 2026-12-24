import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { createIdempotencyKey, joinSummary, type OutboxDraft } from '../../patterns/outbox';
import {
  SOURCE_DOCUMENT_TYPE,
  businessDateOf,
  type GoodsIssueCreate,
  type GoodsIssueLineUpsert,
  type PickingLine,
  type PickingOrder,
  type QueuedEntry,
} from './picking';

export type PickedLot = components['schemas']['PickedLot'];
export type PickingLineLotUnpick = components['schemas']['PickingLineLotUnpick'];

export interface Bag {
  key: string;
  line: PickingLine;
  lot: PickedLot;
  qty: number;
}

export interface BagGroup {
  line: PickingLine;
  bags: Bag[];
}

export const bagKeyOf = (pickingLineId: number, lotId: number): string =>
  `${String(pickingLineId)}:${String(lotId)}`;

export const isBagMode = (lines: readonly PickingLine[]): boolean =>
  lines.length > 0 && lines.every((line) => line.pickedLots !== undefined);

export const needsBagCheck = (bags: readonly Bag[]): boolean =>
  bags.some((bag) => bag.lot.splitFromLot !== null);

export const wholeLotKeysOf = (bags: readonly Bag[]): string[] =>
  bags.filter((bag) => bag.lot.splitFromLot === null).map((bag) => bag.key);

const ISSUE_PATH = '/logistics/goods-issues';

const UNPICK_PATH = /\/logistics\/picking-orders\/(\d+)\/lines\/(\d+):unpick-lots$/;

export const isUnpickOf = (entry: QueuedEntry, pickingOrderId: number): boolean =>
  Number(UNPICK_PATH.exec(entry.path)?.[1] ?? Number.NaN) === pickingOrderId;

export const pendingIssueKeysOf = (
  entries: readonly QueuedEntry[],
  pickingOrderId: number,
): ReadonlySet<string> => {
  const keys = new Set<string>();

  for (const entry of entries) {
    const body = entry.body as Partial<GoodsIssueCreate> | null;

    if (
      entry.path !== ISSUE_PATH ||
      body?.sourceDocumentTypeCode !== SOURCE_DOCUMENT_TYPE ||
      body.sourceDocumentId !== pickingOrderId ||
      !Array.isArray(body.lines)
    ) {
      continue;
    }

    for (const line of body.lines) {
      if (typeof line.pickingLineId === 'number')
        keys.add(bagKeyOf(line.pickingLineId, line.lotId));
    }
  }

  return keys;
};

export const openBagsOf = (
  lines: readonly PickingLine[],
  pendingIssued: ReadonlySet<string> = new Set(),
): Bag[] =>
  lines.flatMap((line) =>
    (line.pickedLots ?? []).flatMap((lot) => {
      const key = bagKeyOf(line.pickingLineId, lot.lotId);
      const qty = lot.qty - lot.issuedQty;

      return qty > 0 && !pendingIssued.has(key) ? [{ key, line, lot, qty }] : [];
    }),
  );

export const bagGroupsOf = (bags: readonly Bag[]): BagGroup[] => {
  const groups: BagGroup[] = [];

  for (const bag of bags) {
    const group = groups.find((each) => each.line.pickingLineId === bag.line.pickingLineId);

    if (group === undefined) groups.push({ line: bag.line, bags: [bag] });
    else group.bags.push(bag);
  }

  return groups;
};

export type BagScan =
  | { kind: 'ok'; bag: Bag }
  | { kind: 'again'; bag: Bag }
  | { kind: 'issued' }
  | { kind: 'box' }
  | { kind: 'other' };

export const scanBagOf = (
  code: string,
  lines: readonly PickingLine[],
  open: readonly Bag[],
  scanned: ReadonlySet<string>,
): BagScan => {
  const bag = open.find((each) => each.lot.lotNo === code);

  if (bag !== undefined) return scanned.has(bag.key) ? { kind: 'again', bag } : { kind: 'ok', bag };

  const picked = lines.flatMap((line) => line.pickedLots ?? []);

  if (picked.some((lot) => lot.lotNo === code)) return { kind: 'issued' };

  if (picked.some((lot) => lot.splitFromLot?.lotNo === code)) return { kind: 'box' };

  return { kind: 'other' };
};

export const toBagIssueDraft = (
  order: PickingOrder,
  bags: readonly Bag[],
  issueTypeCode: string,
  batchId: string,
  now: Date,
  workerNo: string,
  bundled = false,
): OutboxDraft => {
  const occurredAt = now.toISOString();
  const lines: GoodsIssueLineUpsert[] = bags.map((bag) => ({
    pickingLineId: bag.line.pickingLineId,
    itemId: bag.line.itemId,
    lotId: bag.lot.lotId,
    issueQty: bag.qty,
    uomId: bag.line.uomId,
    sourceLocationId: bag.lot.locationId,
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
    lines,
  };

  return {
    label: messages.materialPicking.record.issued,
    summary: joinSummary(order.pickingOrderNo, messages.materialPicking.bags.count(lines.length)),
    workerNo,
    idempotencyKey: createIdempotencyKey(),
    method: 'POST',
    path: ISSUE_PATH,
    body,
    batchId,
    occurredAt,
    confirmation: 'pending',
  };
};

export const toUnpickDrafts = (
  order: PickingOrder,
  bags: readonly Bag[],
  batchId: string,
  now: Date,
  workerNo: string,
): OutboxDraft[] => {
  const occurredAt = now.toISOString();

  return bagGroupsOf(bags).map((group) => {
    const body: PickingLineLotUnpick = {
      lotIds: group.bags.map((bag) => bag.lot.lotId),
      businessDate: businessDateOf(now),
      occurredAt,
    };

    return {
      label: messages.materialPicking.record.unpicked,
      summary: joinSummary(
        group.line.itemCode ?? String(group.line.itemId),
        messages.materialPicking.bags.count(group.bags.length),
      ),
      workerNo,
      idempotencyKey: createIdempotencyKey(),
      method: 'POST',
      path: `/logistics/picking-orders/${String(order.pickingOrderId)}/lines/${String(group.line.pickingLineId)}:unpick-lots`,
      body,
      batchId,
      occurredAt,
      confirmation: 'pending',
    };
  });
};

export const keepOpen = (
  scanned: ReadonlySet<string>,
  open: readonly Bag[],
): { kept: Set<string>; gone: string[] } => {
  const openKeys = new Set(open.map((bag) => bag.key));
  const kept = new Set([...scanned].filter((key) => openKeys.has(key)));

  return { kept, gone: [...scanned].filter((key) => !openKeys.has(key)) };
};
