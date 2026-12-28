import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { locationNameOrCode } from '../../patterns/location-label';
import { isDividingLocation, isWarehouseWhole } from '../../patterns/locations';
import {
  createIdempotencyKey,
  joinSummary,
  summaryOfNames,
  type OutboxDraft,
} from '../../patterns/outbox';
import { businessDateOf } from '../putaway/putaway';

export type Warehouse = components['schemas']['Warehouse'];
export type Location = components['schemas']['Location'];
export type Lot = components['schemas']['Lot'];
export type GoodsReceiptCreate = components['schemas']['GoodsReceiptCreate'];
export type GoodsReceiptLineCreate = components['schemas']['GoodsReceiptLineCreate'];
export type PutawayTaskComplete = components['schemas']['PutawayTaskComplete'];

export const RECEIPT_LABEL = messages.productReceipt.record.received;
export const PUTAWAY_LABEL = messages.productReceipt.record.putaway;

export const PRODUCT = 'PRODUCT';

export const INSPECTION_PENDING = 'INSPECTION_PENDING';

export interface DraftLine {
  key: string;
  itemId: number;
  lotId: number;
  uomId: number;
  goodQty: number;
  receivableQty: number | null;
  expectedQty: number;
  qty: string;
}

const PRODUCT_LOT_TYPES: readonly string[] = ['PRODUCTION', 'PRODUCT'];

export const WIP_LOT_TYPE = 'WIP';

export type LotRefusal =
  'semiFinished' | 'notProduct' | 'voided' | 'noGood' | 'stocked' | 'nothingLeft';

export const goodQtyOf = (lot: Pick<Lot, 'progress'>): number => lot.progress?.goodQty ?? 0;

export const receivableQtyOf = (lot: Pick<Lot, 'progress'>): number | null =>
  lot.progress?.receivableQty ?? null;

export const lotRefusalOf = (
  lot: Pick<Lot, 'lotTypeCode' | 'lifecycleStatusCode' | 'progress'>,
): LotRefusal | null => {
  if (lot.lotTypeCode === WIP_LOT_TYPE) {
    return 'semiFinished';
  }

  if (!PRODUCT_LOT_TYPES.includes(lot.lotTypeCode)) {
    return 'notProduct';
  }

  if (lot.lifecycleStatusCode === 'VOIDED') {
    return 'voided';
  }

  if (goodQtyOf(lot) <= 0) {
    return 'noGood';
  }

  if (receivableQtyOf(lot) !== 0) {
    return null;
  }

  return (lot.progress?.receivedQty ?? 0) >= goodQtyOf(lot) ? 'stocked' : 'nothingLeft';
};

export const lotLineOf = (lot: Pick<Lot, 'lotId' | 'itemId' | 'uomId' | 'progress'>): DraftLine => {
  const goodQty = goodQtyOf(lot);
  const receivableQty = receivableQtyOf(lot);
  const expectedQty = receivableQty ?? goodQty;

  return {
    key: `lot-${String(lot.lotId)}`,
    itemId: lot.itemId,
    lotId: lot.lotId,
    uomId: lot.uomId,
    goodQty,
    receivableQty,
    expectedQty,
    qty: String(expectedQty),
  };
};

export const withLotLine = (lines: DraftLine[], line: DraftLine): DraftLine[] =>
  lines.some((each) => each.key === line.key) ? lines : [...lines, line];

export type QtyProblem = 'notNumber' | 'negative' | 'zero';

export const qtyProblemOf = (line: DraftLine): QtyProblem | null => {
  const trimmed = line.qty.trim();

  if (trimmed === '') {
    return 'zero';
  }

  const value = Number(trimmed);

  if (!Number.isFinite(value)) {
    return 'notNumber';
  }

  if (value < 0) {
    return 'negative';
  }

  return value === 0 ? 'zero' : null;
};

export const differsFromExpected = (line: DraftLine): boolean => {
  const trimmed = line.qty.trim();

  return trimmed !== '' && Number.isFinite(Number(trimmed)) && Number(trimmed) !== line.expectedQty;
};

export const managesLocations = (locations: Location[]): boolean =>
  locations.some(isDividingLocation);

export const destinationOf = (
  warehouse: Warehouse | null,
  scanned: Location | null,
  locations: Location[],
): Location | null => {
  if (warehouse === null) {
    return null;
  }

  if (managesLocations(locations)) {
    return scanned;
  }

  return locations.find(isWarehouseWhole) ?? null;
};

export const MATCHED = 'matched';
export const NOT_ALLOWED = 'notAllowed';
export const UNDESIGNATED = 'undesignated';
export const ANYWHERE = 'anywhere';
export const CHECKING = 'checking';

export type LocationVerdict =
  typeof MATCHED | typeof NOT_ALLOWED | typeof UNDESIGNATED | typeof ANYWHERE | typeof CHECKING;

export const verdictOf = (
  designated: number[] | undefined,
  itemIds: number[],
  itemRestricted = false,
): LocationVerdict => {
  if (designated === undefined) {
    return CHECKING;
  }

  if (designated.length === 0) {
    return ANYWHERE;
  }

  if (itemIds.every((itemId) => designated.includes(itemId))) {
    return MATCHED;
  }

  return itemRestricted ? NOT_ALLOWED : UNDESIGNATED;
};

export type StockedCheck = 'stocked' | 'clear' | 'unknown' | 'checking';

export const IN_PROCESS_WAREHOUSE = 'IN_PROCESS';

export interface StockProbeRow {
  warehouseId?: number | null;
  onHandQty: number;
}

export const isStocked = (
  rows: readonly StockProbeRow[],
  inProcessWarehouseIds: ReadonlySet<number>,
): boolean => {
  const held = rows.filter((row) => row.onHandQty > 0);
  const inProcess = held.some(
    (row) => row.warehouseId != null && inProcessWarehouseIds.has(row.warehouseId),
  );

  return !inProcess && held.length > 0;
};

export const linesToProbe = (lines: DraftLine[]): DraftLine[] =>
  lines.filter((line) => line.receivableQty === null);

export const stockedLines = (
  lines: DraftLine[],
  checks: ReadonlyMap<number, StockedCheck>,
): DraftLine[] => lines.filter((line) => checks.get(line.lotId) === 'stocked');

export const unverifiedLines = (
  lines: DraftLine[],
  checks: ReadonlyMap<number, StockedCheck>,
): DraftLine[] => lines.filter((line) => (checks.get(line.lotId) ?? 'unknown') === 'unknown');

export interface SubmitInput {
  warehouse: Warehouse | null;
  managed: boolean;
  destination: Location | null;
  lines: DraftLine[];
  hasWorker: boolean;
  plantId: number | null;
  queuedForLots: number;
  verdict: LocationVerdict;
  stocked: ReadonlyMap<number, StockedCheck>;
  confirmedOutside?: boolean;
}

export const canSubmit = ({
  warehouse,
  managed,
  destination,
  lines,
  hasWorker,
  plantId,
  queuedForLots,
  verdict,
  stocked,
  confirmedOutside = false,
}: SubmitInput): boolean => {
  if (
    warehouse === null ||
    destination === null ||
    !hasWorker ||
    plantId === null ||
    queuedForLots > 0 ||
    lines.length === 0
  ) {
    return false;
  }

  if (lines.some((line) => stocked.get(line.lotId) === 'checking')) {
    return false;
  }

  if (stockedLines(lines, stocked).length > 0) {
    return false;
  }

  if (
    managed &&
    verdict !== MATCHED &&
    verdict !== ANYWHERE &&
    !(verdict === UNDESIGNATED && confirmedOutside)
  ) {
    return false;
  }

  return lines.every((line) => qtyProblemOf(line) === null);
};

export const queuedForLotsOf = (entries: { body?: unknown }[], lotIds: number[]): number =>
  entries.filter((entry) => {
    const body = entry.body as { lines?: { lotId?: number }[] } | undefined;

    return (body?.lines ?? []).some(
      (line) => line.lotId !== undefined && lotIds.includes(line.lotId),
    );
  }).length;

export const toReceiptDraft = (
  warehouse: Warehouse,
  destination: Location,
  lines: DraftLine[],
  plantId: number,
  now: Date,
  workerNo: string,
  lotNos: readonly string[] = [],
): OutboxDraft => {
  const body: GoodsReceiptCreate = {
    receiptTypeCode: PRODUCT,
    plantId,
    warehouseId: warehouse.warehouseId,
    receiptDatetime: now.toISOString(),
    businessDate: businessDateOf(now),
    lines: lines.map((line): GoodsReceiptLineCreate => ({
      itemId: line.itemId,
      lotId: line.lotId,
      receiptQty: Number(line.qty.trim()),
      uomId: line.uomId,
      destinationLocationId: destination.locationId,
    })),
  };

  return {
    label: RECEIPT_LABEL,
    summary: joinSummary(summaryOfNames(lotNos), '→', warehouse.warehouseName),
    workerNo,
    idempotencyKey: createIdempotencyKey(),
    method: 'POST',
    path: '/logistics/goods-receipts',
    body,
    occurredAt: now.toISOString(),
    confirmation: 'pending',
  };
};

export const toPutawayDraft = (
  putawayTaskId: number,
  destination: Location,
  now: Date,
  workerNo: string,
  lotNos: readonly string[] = [],
): OutboxDraft => {
  const body: PutawayTaskComplete = {
    actualLocationId: destination.locationId,
    businessDate: businessDateOf(now),
    occurredAt: now.toISOString(),
  };

  return {
    label: PUTAWAY_LABEL,
    summary: joinSummary(summaryOfNames(lotNos), '→', locationNameOrCode(destination)),
    workerNo,
    idempotencyKey: createIdempotencyKey(),
    method: 'POST',
    path: `/logistics/putaway-tasks/${String(putawayTaskId)}:complete`,
    body,
    occurredAt: now.toISOString(),
    confirmation: 'pending',
  };
};

export const putawayTaskIdsOf = (response: unknown): number[] => {
  const lines = (response as { lines?: { putawayTaskId?: number | null }[] } | undefined)?.lines;

  return (lines ?? [])
    .map((line) => line.putawayTaskId)
    .filter((id): id is number => typeof id === 'number');
};
