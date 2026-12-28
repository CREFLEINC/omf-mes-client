import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { locationNameOrCode, type LocationLabelSource } from '../../patterns/location-label';
import {
  createIdempotencyKey,
  joinSummary,
  summaryOfNames,
  type OutboxDraft,
} from '../../patterns/outbox';
import { plantToday } from '../../patterns/plant-time';

export type StockTransfer = components['schemas']['StockTransfer'];
export type StockTransferCreate = components['schemas']['StockTransferCreate'];
export type StockTransferLine = components['schemas']['StockTransferLine'];
export type StockTransferLineUpsert = components['schemas']['StockTransferLineUpsert'];
export type StockTransferArrive = components['schemas']['StockTransferArrive'];
export type LocationMoveCreate = components['schemas']['LocationMoveCreate'];
export type LocationMoveLine = components['schemas']['LocationMoveLine'];

export const SHIP_LABEL = messages.stockTransfer.record.shipped;
export const ARRIVE_LABEL = messages.stockTransfer.record.arrived;
export const MOVE_LABEL = messages.stockTransfer.record.moved;

export const NORMAL = 'NORMAL';
export const DEFECT_RETURN = 'DEFECT_RETURN';

export type TransferType = typeof NORMAL | typeof DEFECT_RETURN;

export interface DraftLine {
  lotId: number;
  lotNo: string;
  itemId: number;
  uomId: number;
  fromLocationId: number;
  warehouseId: number;
  businessUnitId: number;
  onHandQty: number;
  held: boolean;
  qty: string;
}

export interface TransferEnd {
  warehouseId: number;
  businessUnitId: number;
}

export interface BalanceRow {
  onHandQty: number;
  locationId?: number | null;
  warehouseId?: number | null;
  businessUnitId?: number | null;
  inventoryStatusCode?: string | null;
}

export type SourcePick<T extends BalanceRow> =
  | { kind: 'row'; row: T; locationId: number; warehouseId: number; businessUnitId: number }
  | { kind: 'noStock' }
  | { kind: 'inTransit' }
  | { kind: 'unknownBusinessUnit' };

export const sourcePickOf = <T extends BalanceRow>(
  rows: T[],
  warehouses: TransferEnd[],
): SourcePick<T> => {
  let stocked = false;
  let inTransit = false;

  for (const row of rows) {
    const { onHandQty, locationId, warehouseId } = row;

    if (row.inventoryStatusCode === 'IN_TRANSIT') {
      inTransit ||= onHandQty > 0;
      continue;
    }

    if (
      onHandQty <= 0 ||
      locationId === undefined ||
      locationId === null ||
      warehouseId === undefined ||
      warehouseId === null
    ) {
      continue;
    }

    stocked = true;

    const businessUnitId =
      row.businessUnitId ??
      warehouses.find((each) => each.warehouseId === warehouseId)?.businessUnitId ??
      null;

    if (businessUnitId !== null) {
      return { kind: 'row', row, locationId, warehouseId, businessUnitId };
    }
  }

  return { kind: stocked ? 'unknownBusinessUnit' : inTransit ? 'inTransit' : 'noStock' };
};

export type QtyProblem = 'notNumber' | 'notPositive' | 'overStock';

export const qtyProblemOf = (line: DraftLine): QtyProblem | null => {
  const trimmed = line.qty.trim();

  if (trimmed === '') {
    return null;
  }

  const value = Number(trimmed);

  if (!Number.isFinite(value)) {
    return 'notNumber';
  }

  if (value <= 0) {
    return 'notPositive';
  }

  return value > line.onHandQty ? 'overStock' : null;
};

const filled = (lines: DraftLine[]): DraftLine[] => lines.filter((line) => line.qty.trim() !== '');

export const heldLines = (lines: DraftLine[]): DraftLine[] =>
  filled(lines).filter((line) => line.held);

export const mixedSourceWarehouses = (lines: DraftLine[]): boolean =>
  new Set(filled(lines).map((line) => line.warehouseId)).size > 1;

export const sourceEndOf = (lines: DraftLine[]): TransferEnd | null => {
  const first = filled(lines)[0];

  return first === undefined
    ? null
    : { warehouseId: first.warehouseId, businessUnitId: first.businessUnitId };
};

export const canShip = (lines: DraftLine[], hasWorker: boolean, queuedShips: number): boolean => {
  if (!hasWorker || queuedShips > 0 || mixedSourceWarehouses(lines)) {
    return false;
  }

  const entered = filled(lines);

  return entered.length > 0 && entered.every((line) => qtyProblemOf(line) === null);
};

export const moveProblemOf = (
  lines: DraftLine[],
  toLocationId: number,
): { kind: 'samePlace'; at: number } | null => {
  const entered = filled(lines);
  const same = entered.findIndex((line) => line.fromLocationId === toLocationId);

  return same === -1 ? null : { kind: 'samePlace', at: lines.indexOf(entered[same] as DraftLine) };
};

export type MoveBlock = 'other' | 'unassigned' | 'unknown';

export const moveBlockOf = (
  myWarehouseId: number | null | undefined,
  sourceWarehouseId: number | null,
): MoveBlock | null => {
  if (myWarehouseId === undefined) return 'unknown';
  if (myWarehouseId === null) return 'unassigned';

  return sourceWarehouseId !== null && sourceWarehouseId !== myWarehouseId ? 'other' : null;
};

export const canMove = (
  lines: DraftLine[],
  toLocationId: number | null,
  hasWorker: boolean,
  queued: number,
): boolean =>
  toLocationId !== null &&
  canShip(lines, hasWorker, queued) &&
  moveProblemOf(lines, toLocationId) === null;

export const queuedShipsFor = (entries: { body?: unknown }[], lotIds: number[]): number =>
  entries.filter((entry) => {
    const body = entry.body as { lines?: { lotId?: number }[] } | undefined;

    return (body?.lines ?? []).some((line) => lotIds.includes(line.lotId ?? -1));
  }).length;

export const canArrive = (
  transfer: StockTransfer | null,
  toLocationId: number | null,
  hasWorker: boolean,
): boolean => transfer !== null && toLocationId !== null && hasWorker;

export const isSameWarehouse = (fromWarehouseId: number, toWarehouseId: number): boolean =>
  fromWarehouseId === toWarehouseId;

const isOutsideWarehouse = (warehouseCode: string): boolean => warehouseCode.startsWith('OH');

export const byDestinationOrder = (
  a: { warehouseCode: string },
  b: { warehouseCode: string },
): number =>
  Number(isOutsideWarehouse(a.warehouseCode)) - Number(isOutsideWarehouse(b.warehouseCode)) ||
  a.warehouseCode.localeCompare(b.warehouseCode);

export const toShipDraft = (
  type: TransferType,
  from: TransferEnd,
  to: TransferEnd,
  toLocationId: number,
  lines: DraftLine[],
  now: Date,
  workerNo: string,
  toWarehouseName?: string,
): OutboxDraft => {
  const body: StockTransferCreate = {
    transferTypeCode: type,
    fromBusinessUnitId: from.businessUnitId,
    toBusinessUnitId: to.businessUnitId,
    fromWarehouseId: from.warehouseId,
    toWarehouseId: to.warehouseId,
    requestedAt: now.toISOString(),
    businessDate: plantToday(now),
    occurredAt: now.toISOString(),
    lines: filled(lines).map((line): StockTransferLineUpsert => ({
      itemId: line.itemId,
      lotId: line.lotId,
      requestedQty: Number(line.qty.trim()),
      uomId: line.uomId,
      fromLocationId: line.fromLocationId,
      toLocationId,
    })),
  };

  return {
    label: SHIP_LABEL,
    summary: joinSummary(
      summaryOfNames(filled(lines).map((line) => line.lotNo)),
      toWarehouseName === undefined ? undefined : '→',
      toWarehouseName,
    ),
    workerNo,
    idempotencyKey: createIdempotencyKey(),
    method: 'POST',
    path: '/logistics/stock-transfers',
    body,
    occurredAt: now.toISOString(),
    confirmation: 'pending',
  };
};

export const toMoveDraft = (
  warehouseId: number,
  to: LocationLabelSource & { locationId: number },
  lines: DraftLine[],
  now: Date,
  workerNo: string,
): OutboxDraft => {
  const body: LocationMoveCreate = {
    warehouseId,
    businessDate: plantToday(now),
    occurredAt: now.toISOString(),
    lines: filled(lines).map((line): LocationMoveLine => ({
      lotId: line.lotId,
      fromLocationId: line.fromLocationId,
      toLocationId: to.locationId,
      qty: Number(line.qty.trim()),
    })),
  };

  return {
    label: MOVE_LABEL,
    summary: joinSummary(
      summaryOfNames(filled(lines).map((line) => line.lotNo)),
      '→',
      locationNameOrCode(to),
    ),
    workerNo,
    idempotencyKey: createIdempotencyKey(),
    method: 'POST',
    path: '/logistics/location-moves',
    body,
    occurredAt: now.toISOString(),
    confirmation: 'pending',
  };
};

export const PRODUCTION_WAREHOUSE = 'PRODUCTION';
export const MATERIAL_WAREHOUSE = 'MATERIAL';

interface WarehouseKind {
  warehouseTypeCode?: string | null;
}

export const canArrivePartly = (
  from: WarehouseKind | undefined,
  to: WarehouseKind | undefined,
): boolean =>
  from?.warehouseTypeCode === PRODUCTION_WAREHOUSE && to?.warehouseTypeCode === MATERIAL_WAREHOUSE;

export type ArrivalMode = 'all' | 'lots' | 'partly';

export const arrivalModeOf = (
  transfer: { interPlant?: boolean },
  from: WarehouseKind | undefined,
  to: WarehouseKind | undefined,
): ArrivalMode =>
  transfer.interPlant === true ? 'lots' : canArrivePartly(from, to) ? 'partly' : 'all';

export const arrivalInspectionCountOf = (response: unknown): number => {
  const requests = (response as { inspectionRequests?: unknown } | null | undefined)
    ?.inspectionRequests;

  return Array.isArray(requests) ? requests.length : 0;
};

interface WarehousePlant {
  plantId?: number | null;
}

export const isInterPlant = (
  from: WarehousePlant | undefined,
  to: WarehousePlant | undefined,
): boolean => from?.plantId != null && to?.plantId != null && from.plantId !== to.plantId;

export const partLotLines = (lines: DraftLine[]): DraftLine[] =>
  filled(lines).filter((line) => Number(line.qty.trim()) !== line.onHandQty);

export const shippedQtyOf = (line: StockTransferLine): number =>
  line.shippedQty ?? line.requestedQty;

export interface ArrivedLine {
  line: StockTransferLine;
  receivedQty: number;
}

export const receivedQtyOf = (
  line: StockTransferLine,
  edits: ReadonlyMap<number, string>,
): number | null => {
  const text = edits.get(line.stockTransferLineId)?.trim();

  if (text === undefined) {
    return shippedQtyOf(line);
  }

  const qty = Number(text);

  return text !== '' && Number.isFinite(qty) && qty > 0 && qty <= shippedQtyOf(line) ? qty : null;
};

export const arrivedLinesOf = (
  lines: readonly StockTransferLine[],
  checkedLotIds: ReadonlySet<number>,
  edits: ReadonlyMap<number, string>,
): ArrivedLine[] | null => {
  const arrived: ArrivedLine[] = [];

  for (const line of lines) {
    if (!checkedLotIds.has(line.lotId)) continue;

    const receivedQty = receivedQtyOf(line, edits);

    if (receivedQty === null) return null;
    arrived.push({ line, receivedQty });
  }

  return arrived;
};

export interface ArrivalGap {
  line: StockTransferLine;
  shippedQty: number;
  receivedQty: number;
}

export const arrivalGapsOf = (
  lines: readonly StockTransferLine[],
  arrived: readonly ArrivedLine[],
): ArrivalGap[] =>
  [...lines]
    .sort((a, b) => a.lineNo - b.lineNo)
    .map((line) => ({
      line,
      shippedQty: shippedQtyOf(line),
      receivedQty:
        arrived.find((each) => each.line.stockTransferLineId === line.stockTransferLineId)
          ?.receivedQty ?? 0,
    }))
    .filter((gap) => gap.receivedQty < gap.shippedQty);

const arrivePathOf = (stockTransferId: number): string =>
  `/logistics/stock-transfers/${String(stockTransferId)}:arrive`;

export const notYetArrived = <T extends { transfer: Pick<StockTransfer, 'stockTransferId'> }>(
  transfers: readonly T[],
  queued: readonly { path: string }[],
  arrivedIds: ReadonlySet<number>,
): T[] =>
  transfers.filter(
    ({ transfer: { stockTransferId } }) =>
      !arrivedIds.has(stockTransferId) &&
      !queued.some((entry) => entry.path === arrivePathOf(stockTransferId)),
  );

export const toArriveDraft = (
  transfer: StockTransfer,
  arrived: readonly ArrivedLine[],
  toLocationId: number,
  now: Date,
  workerNo: string,
): OutboxDraft => {
  const body: StockTransferArrive = {
    businessDate: plantToday(now),
    occurredAt: now.toISOString(),
    lines: arrived.map(({ line, receivedQty }) => ({
      stockTransferLineId: line.stockTransferLineId,
      receivedQty,
      toLocationId,
    })),
  };

  return {
    label: ARRIVE_LABEL,
    summary: joinSummary(transfer.stockTransferNo, messages.taskFlow.record.count(arrived.length)),
    workerNo,
    idempotencyKey: createIdempotencyKey(),
    method: 'POST',
    path: arrivePathOf(transfer.stockTransferId),
    body,
    occurredAt: now.toISOString(),
    confirmation: 'pending',
  };
};
