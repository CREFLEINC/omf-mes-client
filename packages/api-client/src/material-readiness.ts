import type { Json, NoParameters, Op } from './forward-contract';
import type { components } from './generated/api';

export type ReadinessStatusCode = 'SHORT' | 'INCOMING' | 'READY';
export type ReadinessDueCode = 'OVERDUE' | 'TODAY' | 'LATER';

export interface CarryUnit {
  unitName: string;
  qtyPerUnit: number;
}

export interface MaterialReadinessLine {
  productionWarehouseId: number;
  productionWarehouseCode: string;
  productionWarehouseName: string;
  itemId: number;
  itemCode: string;
  itemName: string;
  uomCode: string;
  requiredQty: number;
  lineLeftoverQty: number;
  stockQty: number;
  inTransitQty: number;
  pendingIssueQty: number;
  shortageQty: number;
  returnPendingQty?: number;
  materialWarehouseQty: number;
  carryUnit: CarryUnit | null;
  statusCode: ReadinessStatusCode;
}

export interface MaterialReadinessWorkOrder {
  workOrderId: number;
  workOrderNo: string;
  productionDate: string;
  arrivalDueDate: string;
  dueCode: ReadinessDueCode;
  urgent?: boolean;
  itemId: number;
  itemCode: string;
  itemName: string;
  orderQty: number;
  uomCode: string;
  statusCode: ReadinessStatusCode;
  lines: MaterialReadinessLine[];
}

export interface MaterialReadinessUsage {
  workOrderId: number;
  workOrderNo: string;
  productionDate: string;
  arrivalDueDate: string;
  itemCode: string;
  itemName: string;
  requiredQty: number;
  remainingQty: number;
}

export interface MaterialReadinessItem extends MaterialReadinessLine {
  arrivalDueDate: string | null;
  dueCode: ReadinessDueCode | null;
  usages: MaterialReadinessUsage[];
}

export interface MaterialReadinessPage<Row> {
  items: Row[];
  page: components['schemas']['PageMeta'];
  statusCounts: Record<ReadinessStatusCode, number>;
}

export interface MaterialReadinessQuery {
  plantId: number;
  productionDateFrom: string;
  productionDateTo: string;
  productionWarehouseId?: number;
  workOrderNo?: string;
  itemId?: number;
  statusCode?: ReadinessStatusCode;
  page: number;
  size: number;
}

export interface MaterialReadinessRequestLine {
  productionWarehouseId: number;
  itemId: number;
  requestedQty: number;
  carryUnitCount: number | null;
  workOrderId: number | null;
}

export interface MaterialReadinessRequest {
  plantId: number;
  productionDateFrom: string;
  productionDateTo: string;
  lines: MaterialReadinessRequestLine[];
}

export interface MaterialReadinessRequestResult {
  issueRequestNos: string[];
  requestedItemCount: number;
}

export type MovementResultCode =
  'MATCHED' | 'IN_TRANSIT' | 'RECEIPT_LATE' | 'RETURN_LATE' | 'QTY_DIFFERENCE';

export interface WarehouseMovementItem {
  itemId: number;
  itemCode: string;
  itemName: string;
  itemSpec?: string | null;
  uomCode: string;
  issuedQty: number;
  receivedQty: number;
  issueInTransitQty: number;
  differenceQty: number;
  returnedQty: number;
  returnReceivedQty: number;
  resultCode: MovementResultCode;
}

export interface WarehouseMovementStock {
  openingQty: number;
  receivedQty: number;
  productionIssuedQty: number;
  returnedQty: number;
  otherQty: number;
  calculatedQty: number;
  systemQty: number;
  differenceQty: number;
  inTransitQty: number;
}

export type MovementDocumentStatusCode = 'RECEIVED' | 'IN_TRANSIT' | 'LATE' | 'DIFFERENCE';
export type MovementResolutionCode = 'LOST' | 'RETURN_TO_SENDER';

export interface WarehouseMovementDocument {
  documentTypeCode: 'GOODS_ISSUE' | 'STOCK_TRANSFER';
  documentLineId: number;
  documentNo: string;
  businessDate: string;
  directionCode: 'ISSUE' | 'RETURN';
  carryUnitName: string | null;
  carryUnitCount: number | null;
  sentQty: number;
  receivedQty: number | null;
  openDifferenceQty: number;
  differenceReasonName: string | null;
  statusCode: MovementDocumentStatusCode;
  lateDays: number;
  approvalPending: boolean;
  versionNo: number;
  shopfloorReceiptId: number | null;
  shopfloorReceiptVersionNo: number | null;
  shopfloorReceipts?: WarehouseMovementReceipt[];
}

export interface WarehouseMovementReceipt {
  shopfloorReceiptId: number;
  shopfloorReceiptNo: string;
  versionNo: number;
  receivedQty: number;
  receivedAt: string;
}

export interface WarehouseMovementDetail {
  item: WarehouseMovementItem;
  stock: WarehouseMovementStock;
  documents: WarehouseMovementDocument[];
}

export interface WarehouseMovementRange {
  plantId: number;
  dateFrom: string;
  dateTo: string;
  materialWarehouseId?: number;
  productionWarehouseId?: number;
}

export interface WarehouseMovementQuery extends WarehouseMovementRange {
  itemId?: number;
  resultCode?: MovementResultCode;
  page: number;
  size: number;
}

export interface WarehouseMovementPage {
  items: WarehouseMovementItem[];
  page: components['schemas']['PageMeta'];
  resultCounts: Record<MovementResultCode, number>;
}

export interface WarehouseMovementDocumentQuery extends WarehouseMovementRange {
  itemId?: number;
  directionCode?: WarehouseMovementDocument['directionCode'];
  statusCode?: MovementDocumentStatusCode;
  page: number;
  size: number;
}

export interface WarehouseMovementDocumentRow {
  documentTypeCode: WarehouseMovementDocument['documentTypeCode'];
  documentNo: string;
  businessDate: string;
  directionCode: WarehouseMovementDocument['directionCode'];
  fromWarehouseId: number;
  fromWarehouseCode: string;
  fromWarehouseName: string;
  toWarehouseId: number;
  toWarehouseCode: string;
  toWarehouseName: string;
  itemId: number;
  itemCode: string;
  itemName: string;
  itemSpec?: string | null;
  uomCode: string;
  sentQty: number;
  receivedQty: number | null;
  inTransitQty: number;
  differenceQty: number;
  openDifferenceQty?: number;
  statusCode: MovementDocumentStatusCode;
  lateDays: number;
}

export interface WarehouseMovementDocumentPage {
  items: WarehouseMovementDocumentRow[];
  page: components['schemas']['PageMeta'];
  statusCounts: Record<MovementDocumentStatusCode, number>;
}

export interface MovementDifferenceResolve {
  documentTypeCode: WarehouseMovementDocument['documentTypeCode'];
  documentLineId: number;
  versionNo: number;
  resolutionCode: MovementResolutionCode;
  qty: number;
  reason: string;
  businessDate: string;
  occurredAt: string;
}

export interface MovementDifferenceResolved {
  resolutionId: number;
  approvalRequestNo: string | null;
}

export interface ShopfloorReceiptCancel {
  versionNo: number;
  cancelReason: string;
}

type ErrorBody = Json<components['schemas']['ErrorResponse']>;
type ReadErrors = { 400: ErrorBody; 401: ErrorBody; 403: ErrorBody; 404: ErrorBody };
type NoPath = { path?: never };
type WriteHeader = { 'Idempotency-Key': string };

type ReadPath<Query, PathParameter, Result> = {
  parameters: NoParameters;
  get: Op<
    { query: Query; header?: never; cookie?: never } & PathParameter,
    never,
    ReadErrors & { 200: Json<Result> }
  >;
  put?: never;
  post?: never;
  delete?: never;
  options?: never;
  head?: never;
  patch?: never;
  trace?: never;
};

type WritePath<
  Body,
  Result,
  PathParameter = NoPath,
  Created = 201,
  Header extends WriteHeader = WriteHeader,
> = {
  parameters: NoParameters;
  get?: never;
  put?: never;
  post: Op<
    { query?: never; header: Header; cookie?: never } & PathParameter,
    { content: { 'application/json': Body } },
    ReadErrors & { [Status in Created & number]: Json<Result> } & { 409: ErrorBody }
  >;
  delete?: never;
  options?: never;
  head?: never;
  patch?: never;
  trace?: never;
};

export interface MaterialReadinessPaths {
  '/logistics/material-readiness/work-orders': ReadPath<
    MaterialReadinessQuery,
    NoPath,
    MaterialReadinessPage<MaterialReadinessWorkOrder>
  >;
  '/logistics/material-readiness/items': ReadPath<
    MaterialReadinessQuery,
    NoPath,
    MaterialReadinessPage<MaterialReadinessItem>
  >;
  '/logistics/material-readiness/requests': WritePath<
    MaterialReadinessRequest,
    MaterialReadinessRequestResult
  >;
  '/logistics/warehouse-movements': ReadPath<WarehouseMovementQuery, NoPath, WarehouseMovementPage>;
  '/logistics/warehouse-movement-documents': ReadPath<
    WarehouseMovementDocumentQuery,
    NoPath,
    WarehouseMovementDocumentPage
  >;
  '/logistics/warehouse-movements/{itemId}': ReadPath<
    WarehouseMovementRange,
    { path: { itemId: number } },
    WarehouseMovementDetail
  >;
  '/logistics/warehouse-movements/differences:resolve': WritePath<
    MovementDifferenceResolve,
    MovementDifferenceResolved
  >;
  '/logistics/shopfloor-receipts/{shopfloorReceiptId}:cancel': WritePath<
    ShopfloorReceiptCancel,
    components['schemas']['ShopfloorReceiptDetailResponse'],
    { path: { shopfloorReceiptId: number } },
    200,
    WriteHeader & { 'X-Worker-No'?: components['parameters']['WorkerNoOptional'] }
  >;
}
