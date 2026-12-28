import type {
  MovementDocumentStatusCode,
  MovementResultCode,
  WarehouseMovementDocument,
  WarehouseMovementDocumentQuery,
  WarehouseMovementDocumentRow,
  WarehouseMovementItem,
  WarehouseMovementQuery,
  WarehouseMovementRange,
  WarehouseMovementReceipt,
} from '@omf-mes/api-client';
import type { ChipStatus } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { toCsvText } from '../../patterns/csv';
import { formatQty } from '../../patterns/package-qty';

const t = messages.warehouseMovement;

export const RESULT_CODES: readonly MovementResultCode[] = [
  'QTY_DIFFERENCE',
  'RECEIPT_LATE',
  'RETURN_LATE',
  'IN_TRANSIT',
  'MATCHED',
];

export type MovementView = 'ITEM' | 'DOCUMENT';
export type MovementDirection = WarehouseMovementDocument['directionCode'];

export const DIRECTIONS: readonly MovementDirection[] = ['ISSUE', 'RETURN'];

export const DOCUMENT_STATUS_CODES: readonly MovementDocumentStatusCode[] = [
  'DIFFERENCE',
  'LATE',
  'IN_TRANSIT',
  'RECEIVED',
];

export const RESULT_TONE: Record<MovementResultCode, ChipStatus> = {
  QTY_DIFFERENCE: 'error',
  RECEIPT_LATE: 'error',
  RETURN_LATE: 'error',
  IN_TRANSIT: 'info',
  MATCHED: 'success',
};

export interface MovementFilters {
  from: string;
  to: string;
  materialWarehouse: string;
  productionWarehouse: string;
  item: string;
  direction: MovementDirection | '';
}

export interface MovementState {
  view: MovementView;
  plant: string;
  filters: MovementFilters;
  result: MovementResultCode | null;
  documentStatus: MovementDocumentStatusCode | null;
  page: number;
  id: number | null;
  documentRow: string;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^[1-9]\d*$/;

const readMatch = (value: string | null, pattern: RegExp): string =>
  value !== null && pattern.test(value) ? value : '';

export const defaultFilters = (today: string): MovementFilters => ({
  from: `${today.slice(0, 7)}-01`,
  to: today,
  materialWarehouse: '',
  productionWarehouse: '',
  item: '',
  direction: '',
});

const MAX_DAYS = 92;

const earliestFrom = (to: string): string => {
  const date = new Date(`${to}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - (MAX_DAYS - 1));
  return date.toISOString().slice(0, 10);
};

export const readState = (params: URLSearchParams, today: string): MovementState => {
  const base = defaultFilters(today);
  const to = readMatch(params.get('to'), DATE) || base.to;
  const from = readMatch(params.get('from'), DATE) || (base.from > to ? to : base.from);
  const page = Number(params.get('page'));
  const id = readMatch(params.get('id'), ID);
  const view = params.get('view') === 'document' ? 'DOCUMENT' : 'ITEM';
  const isDocument = view === 'DOCUMENT';
  const status = params.get('st');
  const direction = params.get('dir');
  return {
    view,
    plant: readMatch(params.get('plant'), ID),
    filters: {
      from: from > to ? to : from < earliestFrom(to) ? earliestFrom(to) : from,
      to,
      materialWarehouse: readMatch(params.get('mw'), ID),
      productionWarehouse: readMatch(params.get('pw'), ID),
      item: readMatch(params.get('item'), ID),
      direction: (isDocument && DIRECTIONS.find((code) => code === direction)) || '',
    },
    result: (!isDocument && RESULT_CODES.find((code) => code === status)) || null,
    documentStatus: (isDocument && DOCUMENT_STATUS_CODES.find((code) => code === status)) || null,
    page: Number.isInteger(page) && page > 1 ? page : 1,
    id: id === '' ? null : Number(id),
    documentRow: isDocument && id !== '' ? (params.get('doc') ?? '') : '',
  };
};

export const toSearchParams = (state: MovementState): URLSearchParams => {
  const params = new URLSearchParams();
  const isDocument = state.view === 'DOCUMENT';
  if (isDocument) params.set('view', 'document');
  if (state.plant !== '') params.set('plant', state.plant);
  const { from, to, materialWarehouse, productionWarehouse, item, direction } = state.filters;
  params.set('from', from);
  params.set('to', to);
  if (materialWarehouse !== '') params.set('mw', materialWarehouse);
  if (productionWarehouse !== '') params.set('pw', productionWarehouse);
  if (item !== '') params.set('item', item);
  if (isDocument && direction !== '') params.set('dir', direction);
  const status = isDocument ? state.documentStatus : state.result;
  if (status !== null) params.set('st', status);
  if (state.page > 1) params.set('page', String(state.page));
  if (state.id !== null) params.set('id', String(state.id));
  if (isDocument && state.id !== null && state.documentRow !== '') {
    params.set('doc', state.documentRow);
  }
  return params;
};

export const toRange = (plantId: number, filters: MovementFilters): WarehouseMovementRange => ({
  plantId,
  dateFrom: filters.from,
  dateTo: filters.to,
  ...(filters.materialWarehouse === ''
    ? {}
    : { materialWarehouseId: Number(filters.materialWarehouse) }),
  ...(filters.productionWarehouse === ''
    ? {}
    : { productionWarehouseId: Number(filters.productionWarehouse) }),
});

export const toQuery = (
  plantId: number,
  state: Pick<MovementState, 'filters' | 'result' | 'page'>,
  size: number,
): WarehouseMovementQuery => ({
  ...toRange(plantId, state.filters),
  ...(state.filters.item === '' ? {} : { itemId: Number(state.filters.item) }),
  ...(state.result === null ? {} : { resultCode: state.result }),
  page: state.page,
  size,
});

export const toDocumentQuery = (
  plantId: number,
  state: Pick<MovementState, 'filters' | 'documentStatus' | 'page'>,
  size: number,
): WarehouseMovementDocumentQuery => ({
  ...toRange(plantId, state.filters),
  ...(state.filters.item === '' ? {} : { itemId: Number(state.filters.item) }),
  ...(state.filters.direction === '' ? {} : { directionCode: state.filters.direction }),
  ...(state.documentStatus === null ? {} : { statusCode: state.documentStatus }),
  page: state.page,
  size,
});

export const movementRowKey = (row: WarehouseMovementDocumentRow): string =>
  [row.documentNo, row.itemId, row.fromWarehouseId, row.toWarehouseId].join('~');

export const documentNoOf = (rowKey: string): string => rowKey.split('~')[0] ?? '';

type DocumentStatusSource = Pick<
  WarehouseMovementDocument,
  'statusCode' | 'directionCode' | 'lateDays' | 'openDifferenceQty'
>;

export const movementRowStatusText = (row: WarehouseMovementDocumentRow): string =>
  documentStatusText({ ...row, openDifferenceQty: row.openDifferenceQty ?? row.differenceQty });

export const documentStatusText = (row: DocumentStatusSource): string => {
  switch (row.statusCode) {
    case 'RECEIVED':
      return t.detail.received[row.directionCode];
    case 'IN_TRANSIT':
      return t.detail.inTransit;
    case 'LATE':
      return t.detail.late[row.directionCode](row.lateDays);
    case 'DIFFERENCE':
      return row.openDifferenceQty > 0
        ? t.detail.difference(formatQty(row.openDifferenceQty))
        : t.detail.lost;
  }
};

export const DOCUMENT_TONE: Record<WarehouseMovementDocument['statusCode'], ChipStatus> = {
  RECEIVED: 'success',
  IN_TRANSIT: 'info',
  LATE: 'error',
  DIFFERENCE: 'error',
};

export const documentKey = (
  row: Pick<WarehouseMovementDocument, 'documentTypeCode' | 'documentLineId'>,
): string => `${row.documentTypeCode}-${String(row.documentLineId)}`;

const STATUS_WEIGHT: Record<WarehouseMovementDocument['statusCode'], number> = {
  DIFFERENCE: 3,
  LATE: 2,
  IN_TRANSIT: 1,
  RECEIVED: 0,
};

export const mergeReceipts = (
  left: readonly WarehouseMovementReceipt[],
  right: readonly WarehouseMovementReceipt[],
): WarehouseMovementReceipt[] => {
  const merged = new Map<number, WarehouseMovementReceipt>();
  for (const receipt of [...left, ...right]) {
    const current = merged.get(receipt.shopfloorReceiptId);
    merged.set(
      receipt.shopfloorReceiptId,
      current === undefined
        ? receipt
        : { ...current, receivedQty: current.receivedQty + receipt.receivedQty },
    );
  }
  return [...merged.values()].sort(
    (a, b) =>
      a.receivedAt.localeCompare(b.receivedAt) || a.shopfloorReceiptId - b.shopfloorReceiptId,
  );
};

const mergeLine = (
  into: WarehouseMovementDocument,
  line: WarehouseMovementDocument,
): WarehouseMovementDocument => ({
  ...into,
  ...(into.shopfloorReceipts === undefined && line.shopfloorReceipts === undefined
    ? {}
    : {
        shopfloorReceipts: mergeReceipts(
          into.shopfloorReceipts ?? [],
          line.shopfloorReceipts ?? [],
        ),
      }),
  sentQty: into.sentQty + line.sentQty,
  receivedQty:
    into.receivedQty === null && line.receivedQty === null
      ? null
      : (into.receivedQty ?? 0) + (line.receivedQty ?? 0),
  openDifferenceQty: into.openDifferenceQty + line.openDifferenceQty,
  statusCode:
    STATUS_WEIGHT[line.statusCode] > STATUS_WEIGHT[into.statusCode]
      ? line.statusCode
      : into.statusCode,
  lateDays: Math.max(into.lateDays, line.lateDays),
  approvalPending: into.approvalPending || line.approvalPending,
  shopfloorReceiptId: into.shopfloorReceiptId ?? line.shopfloorReceiptId,
  shopfloorReceiptVersionNo: into.shopfloorReceiptVersionNo ?? line.shopfloorReceiptVersionNo,
});

export const documentRows = (
  lines: readonly WarehouseMovementDocument[],
): WarehouseMovementDocument[] => {
  const merged = new Map<string, WarehouseMovementDocument>();
  for (const line of lines) {
    const key = `${line.documentTypeCode}-${line.directionCode}-${line.documentNo}`;
    const current = merged.get(key);
    merged.set(key, current === undefined ? line : mergeLine(current, line));
  }
  return [...merged.values()];
};

export const movementCsv = (rows: readonly WarehouseMovementItem[]): string => {
  const c = t.list.columns;
  return toCsvText(
    [
      { header: c.code, value: (row) => row.itemCode },
      { header: c.name, value: (row) => row.itemName },
      { header: c.uom, value: (row) => row.uomCode },
      { header: c.issued, value: (row) => String(row.issuedQty) },
      { header: c.received, value: (row) => String(row.receivedQty) },
      { header: c.inTransit, value: (row) => String(row.issueInTransitQty) },
      { header: c.difference, value: (row) => String(row.differenceQty) },
      { header: c.returned, value: (row) => String(row.returnedQty) },
      { header: c.returnReceived, value: (row) => String(row.returnReceivedQty) },
      { header: c.result, value: (row) => t.result[row.resultCode] },
    ],
    rows,
  );
};

export const movementDocumentCsv = (rows: readonly WarehouseMovementDocumentRow[]): string => {
  const c = t.documents.columns;
  return toCsvText(
    [
      { header: c.date, value: (row) => row.businessDate },
      { header: c.direction, value: (row) => t.detail.direction[row.directionCode] },
      { header: c.no, value: (row) => row.documentNo },
      { header: c.code, value: (row) => row.itemCode },
      { header: c.name, value: (row) => row.itemName },
      { header: c.uom, value: (row) => row.uomCode },
      { header: c.from, value: (row) => row.fromWarehouseCode },
      { header: c.to, value: (row) => row.toWarehouseCode },
      { header: c.sent, value: (row) => String(row.sentQty) },
      {
        header: c.received,
        value: (row) => (row.receivedQty === null ? '' : String(row.receivedQty)),
      },
      { header: c.inTransit, value: (row) => String(row.inTransitQty) },
      { header: c.difference, value: (row) => String(row.differenceQty) },
      { header: c.status, value: movementRowStatusText },
    ],
    rows,
  );
};
