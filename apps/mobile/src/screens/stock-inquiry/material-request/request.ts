import type { ApiError, components } from '@omf-mes/api-client';

import { MATERIAL_WAREHOUSE, PRODUCTION_WAREHOUSE } from '../../../patterns/warehouse-types';

export type IssueRequest = components['schemas']['MaterialIssueRequest'];
export type IssueRequestLine = components['schemas']['MaterialIssueRequestLine'];
export type RequestCreated = components['schemas']['ReplenishmentRequestCreated'];
export type Warehouse = components['schemas']['Warehouse'];
type FreeStockRow = components['schemas']['FreeStockRow'];

export const FREE_STOCK_WAREHOUSES_MAX = 20;
export const WATCHED_STATUSES = ['DISPATCHED', 'IN_PROGRESS', 'COMPLETED'] as const;

const PIECE_UOM = 'EA';
const SERVER_FAULT = 500;

export interface RequestSources {
  warehouses: Warehouse[];
  linkedWarehouseId: number | null;
}

export const requestSourcesOf = (
  warehouses: readonly Warehouse[],
  ownWarehouseId: number,
): RequestSources => {
  const own = warehouses.find((each) => each.warehouseId === ownWarehouseId);
  const inPlant = warehouses.filter((each) => each.plantId === own?.plantId && each.isActive);
  const materials = inPlant.filter(
    (each) => each.warehouseTypeCode === MATERIAL_WAREHOUSE && !each.isDefect,
  );
  const linked = materials.find((each) => each.warehouseId === own?.replenishSourceWarehouseId);

  if (linked === undefined) {
    return { warehouses: materials.slice(0, FREE_STOCK_WAREHOUSES_MAX), linkedWarehouseId: null };
  }

  const linkedIds = new Set(
    inPlant
      .filter((each) => each.warehouseTypeCode === PRODUCTION_WAREHOUSE)
      .map((each) => each.replenishSourceWarehouseId),
  );
  const others = materials.filter((each) => each !== linked && linkedIds.has(each.warehouseId));

  return {
    warehouses: [linked, ...others].slice(0, FREE_STOCK_WAREHOUSES_MAX),
    linkedWarehouseId: linked.warehouseId,
  };
};

export interface FreeStock {
  warehouseId: number;
  warehouseCode: string;
  freeQty: number;
}

export const freeStocksOf = (
  rows: readonly FreeStockRow[],
  { warehouses, linkedWarehouseId }: RequestSources,
): FreeStock[] => {
  const linkedFirst = ({ warehouseId }: FreeStock): number =>
    warehouseId === linkedWarehouseId ? 0 : 1;

  return rows
    .flatMap(({ warehouseId, freeQty }) => {
      const warehouse = warehouses.find((each) => each.warehouseId === warehouseId);

      return warehouse === undefined || freeQty <= 0
        ? []
        : [{ warehouseId, warehouseCode: warehouse.warehouseCode, freeQty }];
    })
    .sort(
      (left, right) =>
        linkedFirst(left) - linkedFirst(right) ||
        right.freeQty - left.freeQty ||
        left.warehouseId - right.warehouseId,
    );
};

export type RequestStage = 'waiting' | 'picking' | 'arriving';

const isArriving = ({ receiptSummary }: IssueRequest): boolean =>
  (receiptSummary?.issuedCount ?? 0) > (receiptSummary?.receivedCount ?? 0);

export const stageOf = (request: IssueRequest): RequestStage | null => {
  switch (request.replenishmentStatus) {
    case 'DISPATCHED':
      return 'waiting';
    case 'IN_PROGRESS':
      return 'picking';
    case 'COMPLETED':
      return isArriving(request) ? 'arriving' : null;
    default:
      return null;
  }
};

export const canCancel = (request: IssueRequest): boolean =>
  request.replenishmentOriginCode === 'DIRECT' &&
  stageOf(request) === 'waiting' &&
  request.versionNo !== undefined;

export const hasManyItems = (request: IssueRequest): boolean => (request.lineCount ?? 1) > 1;

export type QtyProblem = 'integer' | 'positive';

export interface QtyEntry {
  qty: number | null;
  problem: QtyProblem | null;
}

export const readQty = (text: string, uomCode: string): QtyEntry => {
  const trimmed = text.replaceAll(',', '').trim();
  const qty = Number(trimmed);

  if (trimmed === '' || !Number.isFinite(qty)) return { qty: null, problem: null };
  if (qty <= 0) return { qty: null, problem: 'positive' };
  if (uomCode === PIECE_UOM && !Number.isInteger(qty)) return { qty: null, problem: 'integer' };

  return { qty, problem: null };
};

export interface RequestResult {
  requestNo: string;
  sourceWarehouseId: number | null;
  sentQty: number;
  askedQty: number;
}

export const resultOf = (created: RequestCreated, askedQty: number): RequestResult | null => {
  const [request] = created.requests;

  return request === undefined
    ? null
    : {
        requestNo: request.issueRequestNo,
        sourceWarehouseId: request.sourceWarehouseId ?? null,
        sentQty: request.qtySummary?.requestedQty ?? askedQty,
        askedQty,
      };
};

export const isOutcomeUnknown = (error: ApiError): boolean =>
  error.kind === 'network' || (error.status ?? 0) >= SERVER_FAULT;

export type RequestFailure =
  { kind: 'unknown' | 'changed' } | { kind: 'refused'; message: string | null };

export const requestFailureOf = (error: ApiError): RequestFailure => {
  if (isOutcomeUnknown(error)) return { kind: 'unknown' };
  if (error.kind === 'conflict') return { kind: 'changed' };

  const text = (
    error.kind === 'validation' || error.kind === 'stateLocked'
      ? error.errors[0]?.message
      : error.kind === 'http'
        ? error.message
        : undefined
  )?.trim();

  return { kind: 'refused', message: text === undefined || text === '' ? null : text };
};
