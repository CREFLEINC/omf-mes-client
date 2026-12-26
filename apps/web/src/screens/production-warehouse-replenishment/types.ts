import {
  demandLineCodes,
  type ApiError,
  type components,
  type DemandWorkOrder,
} from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import type { PackageFitNote } from '../../patterns/package-fit-tip';
import { toPlantDateTimeParts } from '../../patterns/plant-time';
import { destinationLocationLabel } from '../../patterns/system-location';
import type {
  MaterialIssueRequest,
  MaterialIssueRequestDetail,
  ReplenishmentGoodsIssue,
  ReplenishmentQtySummary,
  ReplenishmentStatusCode,
} from './api-types';

const t = messages.productionWarehouseReplenishment;

type Line = components['schemas']['MaterialIssueRequestLine'];

export type ReplenishmentStatus =
  'WAITING' | 'RELEASED' | 'IN_PROGRESS' | 'DONE' | 'CLOSED' | 'CANCELLED';

export const FILTER_STATUSES: readonly ReplenishmentStatus[] = [
  'RELEASED',
  'IN_PROGRESS',
  'DONE',
  'CLOSED',
  'CANCELLED',
];

export const STATUS_TONE: Record<
  ReplenishmentStatus,
  'info' | 'success' | 'warning' | 'idle' | 'error'
> = {
  WAITING: 'idle',
  RELEASED: 'info',
  IN_PROGRESS: 'info',
  DONE: 'success',
  CLOSED: 'idle',
  CANCELLED: 'idle',
};

export const REMAINDER_CLOSED = 'REMAINDER_CLOSED';

export const SERVER_STATUS: Record<
  Exclude<ReplenishmentStatus, 'WAITING'>,
  ReplenishmentStatusCode
> = {
  RELEASED: 'DISPATCHED',
  IN_PROGRESS: 'IN_PROGRESS',
  DONE: 'COMPLETED',
  CLOSED: 'REMAINDER_CLOSED',
  CANCELLED: 'CANCELLED',
};

const FROM_SERVER: Record<ReplenishmentStatusCode, ReplenishmentStatus> = {
  DISPATCHED: 'RELEASED',
  IN_PROGRESS: 'IN_PROGRESS',
  COMPLETED: 'DONE',
  REMAINDER_CLOSED: 'CLOSED',
  CANCELLED: 'CANCELLED',
};

export interface ReplenishmentRequestView {
  id: number;
  no: string;
  origin: string | null;
  productionWarehouseId: number | null;
  productionWarehouseName: string;
  sourceWarehouseName: string;
  destinationName: string;
  lineCount: number;
  shortage: number;
  status: ReplenishmentStatus;
  isUrgent: boolean;
  releaseFailed: boolean;
  releaseErrorText: string | null;
  closeReasonCode: NonNullable<MaterialIssueRequest['closeReasonCode']> | null;
  closeReasonDetailCode: string | null;
  closeRemark: string | null;
  closedAt: string | null;
  remarks: string | null;
  requestedAt: string | null;
  receipt: { issuedCount: number; receivedCount: number } | null;
  qty: ReplenishmentQtySummary | null;
  goodsIssues: ReplenishmentGoodsIssue[];
  demandWorkOrders: DemandWorkOrder[];
  lineCodes: string[];
  versionNo: number;
}

export interface ReplenishmentLineView {
  id: number;
  itemCode: string;
  itemName: string;
  uomCode: string;
  requested: number;
  required: number | null;
  packageQty: number | null;
  picked: number;
  issued: number;
  shortage: number;
  lineCodes: string[];
}

export interface ReplenishmentDetailView {
  request: ReplenishmentRequestView;
  lines: ReplenishmentLineView[];
}

const statusOf = (raw: MaterialIssueRequest): ReplenishmentStatus => {
  if (raw.displayStatus === 'WAITING') return 'WAITING';
  if (raw.replenishmentStatus !== null && raw.replenishmentStatus !== undefined) {
    return FROM_SERVER[raw.replenishmentStatus];
  }
  return raw.displayStatus ?? 'WAITING';
};

const isOpenStatus = (status: ReplenishmentStatus): boolean =>
  ['WAITING', 'RELEASED', 'IN_PROGRESS'].includes(status);

export const toRequestView = (raw: MaterialIssueRequest): ReplenishmentRequestView => {
  const status = statusOf(raw);
  const releaseErrorText = raw.releaseErrorText ?? null;
  return {
    id: raw.materialIssueRequestId,
    no: raw.issueRequestNo,
    origin: raw.replenishmentOriginCode ?? null,
    productionWarehouseId: raw.destinationWarehouseId ?? null,
    productionWarehouseName:
      raw.destinationWarehouseName ?? String(raw.destinationWarehouseId ?? ''),
    sourceWarehouseName: raw.sourceWarehouseName ?? String(raw.sourceWarehouseId ?? ''),
    destinationName: destinationLocationLabel(raw),
    lineCount: raw.lineCount ?? 0,
    shortage: (raw.shortageQtyTotal ?? 0) + (raw.dynamicShortageQtyTotal ?? 0),
    status,
    isUrgent: raw.urgent === true && isOpenStatus(status),
    releaseFailed: status === 'WAITING' && releaseErrorText !== null && releaseErrorText !== '',
    releaseErrorText,
    closeReasonCode: raw.closeReasonCode ?? null,
    closeReasonDetailCode: raw.closeReasonDetailCode ?? null,
    closeRemark: raw.closeRemark ?? null,
    closedAt: raw.closedAt ?? null,
    remarks: raw.remarks ?? null,
    requestedAt: raw.releasedAt ?? null,
    receipt: raw.receiptSummary ?? null,
    qty: raw.qtySummary ?? null,
    goodsIssues: raw.goodsIssues ?? [],
    demandWorkOrders: raw.demandWorkOrders ?? [],
    lineCodes: demandLineCodes(raw.demandWorkOrders),
    versionNo: raw.versionNo ?? 0,
  };
};

const toLineView = (raw: Line): ReplenishmentLineView => ({
  id: raw.materialIssueRequestLineId,
  itemCode: raw.itemCode ?? String(raw.itemId),
  itemName: raw.itemName ?? '',
  uomCode: raw.uomCode ?? '',
  requested: raw.requestedQty,
  required: raw.requiredQty ?? null,
  packageQty: raw.packageQty ?? null,
  picked: raw.pickedQty ?? 0,
  issued: raw.issuedQty,
  shortage: (raw.shortageQty ?? 0) + (raw.dynamicShortageQty ?? 0),
  lineCodes: demandLineCodes(raw.demandWorkOrders),
});

export const toDetailView = (raw: MaterialIssueRequestDetail): ReplenishmentDetailView => ({
  request: toRequestView(raw.materialIssueRequest),
  lines: raw.lines.map(toLineView),
});

export const lineClosedQty = (request: ReplenishmentRequestView, line: ReplenishmentLineView) =>
  request.status === 'CLOSED' ? Math.max(0, line.requested - line.issued) : 0;

export const pickedNotIssued = (lines: readonly ReplenishmentLineView[]): number =>
  lines.reduce((sum, line) => sum + Math.max(0, line.picked - line.issued), 0);

export const hasProgress = (
  request: ReplenishmentRequestView,
  lines: readonly ReplenishmentLineView[],
): boolean =>
  request.status === 'IN_PROGRESS' || lines.some((line) => line.issued > 0 || line.picked > 0);

export type DetailAction = 'cancel' | 'close' | 'none';

export const detailAction = (
  request: ReplenishmentRequestView,
  lines: readonly ReplenishmentLineView[],
): DetailAction => {
  if (!isOpenStatus(request.status)) return 'none';
  return hasProgress(request, lines) ? 'close' : 'cancel';
};

export const statusLabel = (request: Pick<ReplenishmentRequestView, 'status'>): string =>
  t.status[request.status];

export const formatQty = (value: number): string => value.toLocaleString('ko-KR');

export const warehouseText = (code: string | null | undefined, name: string): string =>
  code === null || code === undefined || code === '' ? name : `${code} ${name}`;

export const productionWarehouseText = (
  warehouses: readonly { warehouseId: number; warehouseCode: string }[],
  warehouseId: number | null | undefined,
  name: string,
): string =>
  warehouseText(warehouses.find((row) => row.warehouseId === warehouseId)?.warehouseCode, name);

export const qtyWithUom = (value: number, uom: string): string =>
  uom === '' ? formatQty(value) : `${formatQty(value)} ${uom}`;

export const formatDay = (iso: string | null | undefined): string => {
  if (iso === null || iso === undefined || iso === '') return t.common.none;
  const day = new Date(`${iso.slice(0, 10)}T12:00:00Z`).getUTCDay();
  return `${iso.slice(5, 10)}(${messages.plantWorkingDays.weekdays[day] ?? ''})`;
};

export const demandDayOf = (workOrder: DemandWorkOrder): string | null =>
  workOrder.planDate ?? toPlantDateTimeParts(workOrder.plannedStartAt)?.date ?? null;

export const plantMinute = (value: string | null | undefined): string => {
  if (value === null || value === undefined || value === '') return t.common.none;
  const parts = toPlantDateTimeParts(value);
  return parts === null ? value : `${parts.date.slice(5)} ${parts.time}`;
};

export const hasErrorCode = (error: ApiError | null, code: string): boolean => {
  if (error === null) return false;
  switch (error.kind) {
    case 'validation':
    case 'stateLocked':
      return error.errors.some((item) => item.code === code);
    case 'conflict':
    case 'http':
      return error.code === code;
    default:
      return false;
  }
};

export const parseQty = (text: string): number | null => {
  const trimmed = text.replaceAll(',', '').trim();
  if (trimmed === '') return null;
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : null;
};

export const packageFitDetailOf = (line: ReplenishmentLineView): string | null =>
  line.required === null || line.packageQty === null
    ? null
    : messages.packageFit.detail(
        formatQty(line.required),
        formatQty(line.requested),
        formatQty(line.packageQty),
        line.uomCode,
      );

export const packageFitNotesOf = (lines: readonly ReplenishmentLineView[]): PackageFitNote[] =>
  lines.flatMap((line) => {
    if (line.required === null || line.packageQty === null) return [];
    const item = line.itemName === '' ? line.itemCode : line.itemName;
    return [
      {
        item,
        note: messages.packageFit.requested(
          item,
          formatQty(line.requested),
          formatQty(line.required),
          formatQty(line.packageQty),
          line.uomCode,
        ),
      },
    ];
  });
