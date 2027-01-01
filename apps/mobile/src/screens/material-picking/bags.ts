import { requestNoOf, type components } from '@omf-mes/api-client';
import {
  openPickedLotsOf,
  pickedLotKeyOf,
  scanPickedLotOf,
  type PickedLotScan,
} from '@omf-mes/domain';
import { messages } from '@omf-mes/i18n';

import { keepHyphens } from '../../patterns/keep-hyphens';
import { createIdempotencyKey, joinSummary, type OutboxDraft } from '../../patterns/outbox';
import {
  CART_ISSUE_PATH,
  SOURCE_DOCUMENT_TYPE,
  businessDateOf,
  isCartIssueOf,
  type GoodsIssueCreate,
  type GoodsIssueLineUpsert,
  type PickingLine,
  type PickingOrder,
  type QueuedEntry,
} from './picking';

export type PickedLot = components['schemas']['PickedLot'];
type PickingCartIssue = components['schemas']['PickingCartIssue'];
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

export const bagKeyOf = pickedLotKeyOf;

export const bagPlaceOf = ({ lot }: Bag): string =>
  keepHyphens(lot.locationAliasName ?? lot.locationCode);

export const bagPlacesOf = (bags: readonly Bag[]): string =>
  [...new Set(bags.map(bagPlaceOf))].join(', ');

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

export const pendingCartIdsOf = (
  entries: readonly QueuedEntry[],
  pickingOrderId: number,
): ReadonlySet<number> =>
  new Set(
    entries
      .filter((entry) => isCartIssueOf(entry, pickingOrderId))
      .flatMap((entry) => (entry.body as PickingCartIssue).pickingCartIds),
  );

export const openBagsOf: (
  lines: readonly PickingLine[],
  pendingIssued?: ReadonlySet<string>,
) => Bag[] = openPickedLotsOf;

export const goneBagsOf = (
  bags: readonly Bag[],
  latest: readonly PickingLine[] | undefined,
): Bag[] => {
  if (latest === undefined) return [];
  const kept = new Set(
    latest.flatMap((line) =>
      (line.pickedLots ?? [])
        .filter((lot) => lot.qty > 0)
        .map((lot) => bagKeyOf(line.pickingLineId, lot.lotId)),
    ),
  );
  return bags.filter((bag) => !kept.has(bag.key));
};

export const bagGroupsOf = (bags: readonly Bag[]): BagGroup[] => {
  const groups: BagGroup[] = [];

  for (const bag of bags) {
    const group = groups.find((each) => each.line.pickingLineId === bag.line.pickingLineId);

    if (group === undefined) groups.push({ line: bag.line, bags: [bag] });
    else group.bags.push(bag);
  }

  return groups;
};

export type BagScan = PickedLotScan<Bag>;

export const scanBagOf: (
  code: string,
  lines: readonly PickingLine[],
  open: readonly Bag[],
  scanned: ReadonlySet<string>,
) => BagScan = scanPickedLotOf;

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
    summary: joinSummary(requestNoOf(order), messages.materialPicking.bags.count(lines.length)),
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

export const toCartIssueDraft = (
  order: PickingOrder,
  pickingCartIds: number[],
  batchId: string,
  now: Date,
  workerNo: string,
): OutboxDraft => {
  const occurredAt = now.toISOString();
  const body: PickingCartIssue = {
    pickingCartIds,
    issuedAt: occurredAt,
    businessDate: businessDateOf(now),
    occurredAt,
  };

  return {
    label: messages.materialPicking.record.issued,
    summary: joinSummary(
      requestNoOf(order),
      messages.materialPicking.cart.count(pickingCartIds.length),
    ),
    workerNo,
    idempotencyKey: createIdempotencyKey(),
    method: 'POST',
    path: CART_ISSUE_PATH,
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
      ...(group.line.itemCode == null ? {} : { itemCode: group.line.itemCode }),
      qtyText: messages.outboxRejections.pieces(group.bags.length),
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
