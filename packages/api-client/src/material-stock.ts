import type { DirectRegistrationLot, Json, NoParameters, Op } from './forward-contract';
import type { components, paths } from './generated/api';

export type MaterialStockStatusCode = 'NONE' | 'SHORT' | 'ENOUGH' | 'NOT_REQUIRED';

export interface MaterialStock {
  itemId: number;
  itemCode: string;
  itemName: string;
  itemSpec: string | null;
  itemTypeCode: string;
  uomId: number;
  uomCode: string;
  onHandQty: number;
  availableQty: number;
  reservedQty: number;
  pickedQty: number;
  blockedQty: number;
  inTransitQty: number;
  openPurchaseQty: number | null;
  unpickedRequestQty?: number;
  lastTransactionAt: string | null;
  status: MaterialStockStatusCode;
  unitRequiredQty: number | null;
  requiredQty: number | null;
  regrindQty: number | null;
  shortageQty: number | null;
  producibleQty: number | null;
}

export type MaterialStockSortColumn =
  | 'itemCode'
  | 'onHandQty'
  | 'availableQty'
  | 'afterRequestQty'
  | 'openPurchaseQty'
  | 'lastTransactionAt'
  | 'shortageQty'
  | 'producibleQty';

export interface MaterialStockQuery {
  plantId: number;
  warehouseId?: number;
  itemTypeCode?: string[];
  finishedItemId?: number;
  q?: string;
  status?: MaterialStockStatusCode[];
  sort?: `${MaterialStockSortColumn},${'asc' | 'desc'}`;
  page?: number;
  size?: number;
}

export interface MaterialStockPage {
  items: MaterialStock[];
  page: components['schemas']['PageMeta'];
  counts: {
    all: number;
    none: number;
    short: number;
    enough: number;
    notRequired: number;
    requestShort?: number;
    incoming?: number;
  };
  producibleQty: number | null;
}

export interface BomWhereUsedItem {
  itemId: number;
  itemCode: string;
  itemName: string;
  itemSpec: string | null;
  itemTypeCode: string;
  unitRequiredQty: number | null;
  uomId: number;
  uomCode: string;
}

export type StockDirectionCode = 'IN' | 'OUT' | 'MOVE';

export interface InventoryTransactionLineEnd {
  warehouseId: number;
  warehouseCode: string;
  warehouseName: string;
  locationId: number;
  locationCode: string;
  locationAliasName: string | null;
  qualityStatusCode: string;
  inventoryStatusCode: 'AVAILABLE' | 'IN_TRANSIT' | 'ON_HOLD' | 'BLOCKED';
  qtyAfterTransaction: number | null;
}

export interface InventoryTransactionLineEntry {
  inventoryTransactionLineId: number;
  inventoryTransactionId: number;
  businessDate: string;
  lineNo: number;
  transactionNo: string;
  transactionTypeCode: string;
  sourceDocumentTypeCode: string;
  sourceDocumentId: number;
  statusCode: string;
  occurredAt: string;
  reversalOfTransactionId: number | null;
  directionCode: StockDirectionCode;
  itemId: number;
  itemCode: string;
  itemName: string;
  lotId: number | null;
  lotNo: string | null;
  qty: number;
  uomCode: string;
  from: InventoryTransactionLineEnd | null;
  to: InventoryTransactionLineEnd | null;
}

export interface InventoryTransactionLineQuery {
  businessDateFrom: string;
  businessDateTo: string;
  itemId?: number;
  lotId?: number;
  plantId?: number;
  warehouseId?: number;
  locationId?: number;
  excludeLotRestructure?: boolean;
  sort?: `occurredAt,${'asc' | 'desc'}`;
  page?: number;
  size?: number;
}

export interface InventoryTransactionLinePage {
  items: InventoryTransactionLineEntry[];
  page: components['schemas']['PageMeta'];
}

export interface LocationStockPlace {
  locationId: number;
  locationCode: string;
  locationName: string;
  aliasName: string | null;
}

export interface LocationStock {
  location: LocationStockPlace;
  zone: LocationStockPlace | null;
  rack: LocationStockPlace | null;
  level: string | null;
  stock: components['schemas']['InventoryBalance'] | null;
}

export interface LocationStockQuery {
  warehouseId: number;
  stock?: 'ALL' | 'STOCKED' | 'EMPTY';
  scopeLocationId?: number;
  unzoned?: boolean;
  qualityStatusCode?: string;
  q?: string;
  page?: number;
  size?: number;
}

export interface LocationStockPage {
  items: LocationStock[];
  page: components['schemas']['PageMeta'];
  summary: { locationCount: number; lotCount: number };
}

export interface LocationStockZone {
  zone: LocationStockPlace;
  locationCount: number;
  racks: { rack: LocationStockPlace; locationCount: number }[];
}

export interface LocationStockZoneList {
  locationCount: number;
  unzonedCount: number;
  items: LocationStockZone[];
}

export type OqcWorkState = 'WAITING' | 'DONE';

export type InspectionRequestQuery = NonNullable<
  paths['/quality/inspection-requests']['get']['parameters']['query']
> & { oqcWorkState?: OqcWorkState };

export type InspectionRequestListed = components['schemas']['InspectionRequest'] & {
  lastJudgmentCode?: string | null;
};

export interface InspectionRequestPage {
  items: InspectionRequestListed[];
  page: components['schemas']['PageMeta'];
  workStateCounts?: { waiting: number; done: number };
}

export type LabelStateCode = 'UNPRINTED' | 'PRINTED';

interface LabelIssueState {
  issueCount: number;
  lastIssuedAt: string | null;
  lastPrintOutcome: 'PENDING' | 'SUCCEEDED' | 'FAILED' | null;
}

export interface ToolLabelTarget extends LabelIssueState {
  targetId: number;
  code: string;
  name: string;
  typeCode: string;
  cavityCount: number | null;
  labelState: LabelStateCode;
}

export interface ToolLabelTargetQuery {
  targetTypeCode: 'MOLD' | 'EQUIPMENT';
  labelState?: LabelStateCode;
  q?: string;
  code?: string;
  page?: number;
  size?: number;
}

export interface ToolLabelTargetPage {
  items: ToolLabelTarget[];
  page: components['schemas']['PageMeta'];
  unprintedCount: number;
}

export type LocationLabelUsage = 'ACTIVE' | 'INACTIVE' | 'ALL';

export interface LocationLabelTarget extends LabelIssueState {
  location: LocationStockPlace & { isActive: boolean };
  zone: LocationStockPlace | null;
  rack: LocationStockPlace | null;
  level: string | null;
}

export interface LocationLabelZoneQuery {
  warehouseId: number;
  usage?: LocationLabelUsage;
  q?: string;
}

export interface LocationLabelTargetQuery extends LocationLabelZoneQuery {
  labelState?: LabelStateCode;
  lastIssuedDateFrom?: string;
  lastIssuedDateTo?: string;
  scopeLocationId?: number;
  unzoned?: boolean;
  page?: number;
  size?: number;
}

export interface LocationLabelTargetPage {
  items: LocationLabelTarget[];
  page: components['schemas']['PageMeta'];
}

export interface PickingCart {
  pickingCartId: number;
  cartNo: number;
  pickingOrderId: number;
  pickingOrderNo: string;
  issueRequestNo?: string | null;
  statusCode: 'READY' | 'ISSUED' | 'VOIDED';
  closed: boolean;
  printable: boolean;
  item: components['schemas']['GoodsIssueBundle']['item'];
  qty: number;
  cartLoadQty: number;
  uomCode: string;
  lots: { lotId: number; lotNo: string; qty: number }[];
  destination: components['schemas']['SplitMaterialLot']['destination'];
  goodsIssueNo: string | null;
  labelIssue: components['schemas']['SplitMaterialLot']['labelIssue'];
  demandWorkOrders: components['schemas']['DemandWorkOrder'][];
}

export type PrintLabelKindCode = 'SPLIT' | 'BUNDLE' | 'DIRECT' | 'CART';

export type PrintLabelRow = { labelState: LabelStateCode } & (
  | {
      kind: 'SPLIT';
      split: components['schemas']['SplitMaterialLot'];
      splitNo: number | null;
      siblingLotIds: number[];
      groupQty?: number | null;
    }
  | { kind: 'BUNDLE'; bundle: components['schemas']['GoodsIssueBundle'] }
  | { kind: 'DIRECT'; direct: DirectRegistrationLot }
  | { kind: 'CART'; cart: PickingCart }
);

export interface PrintLabelQuery {
  warehouseId?: number;
  labelState?: LabelStateCode;
  kind?: PrintLabelKindCode;
  dateFrom?: string;
  dateTo?: string;
  otherDateFrom?: string;
  otherDateTo?: string;
  batchNo?: string;
  q?: string;
  code?: string;
  lotIds?: number[];
  sort?: 'NEWEST' | 'OLDEST' | 'PLACE';
  groupSplits?: boolean;
  page?: number;
  size?: number;
}

export interface PrintLabelPage {
  items: PrintLabelRow[];
  page: components['schemas']['PageMeta'];
  kindCounts: { split: number; bundle: number; direct: number; cart?: number };
  otherStateTotal: number | null;
}

type ErrorBody = Json<components['schemas']['ErrorResponse']>;
type ReadErrors = { 400: ErrorBody; 401: ErrorBody; 403: ErrorBody };

export type Read<Query, Result> = {
  parameters: NoParameters;
  get: Op<
    { query: Query; header?: never; path?: never; cookie?: never },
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

export type WithQuery<Path extends { get: { parameters: { query?: unknown } } }, Extra> = Omit<
  Path,
  'get'
> & {
  get: Omit<Path['get'], 'parameters'> & {
    parameters: {
      [Key in keyof Path['get']['parameters']]: Key extends 'query'
        ? NonNullable<Path['get']['parameters'][Key]> & Extra
        : Path['get']['parameters'][Key];
    };
  };
};

export interface ItemTextRow {
  itemId: number;
  itemCode: string;
  itemName: string;
  itemSpec: string | null;
  nameKo: string | null;
  nameVi: string | null;
  itemTypeCode: string;
  baseUomId: number;
  fifoPolicyCode: string;
  storageConditionCode: string | null;
  negativeStockAllowed: boolean;
  isActive: boolean;
  defaultProductionLotSize: number | null;
  erpItemGroupCode: string | null;
}

export interface MaterialStockPaths {
  '/mdm/item-texts': Read<{ itemIds?: number[]; itemCodes?: string[] }, { items: ItemTextRow[] }>;
  '/inventory/material-stocks': Read<MaterialStockQuery, MaterialStockPage>;
  '/inventory/transaction-lines': Read<InventoryTransactionLineQuery, InventoryTransactionLinePage>;
  '/inventory/location-stocks': Read<LocationStockQuery, LocationStockPage>;
  '/inventory/location-stock-zones': Read<
    { warehouseId: number; q?: string },
    LocationStockZoneList
  >;
  '/planning/boms:where-used': Read<
    { plantId: number; componentItemId: number },
    { items: BomWhereUsedItem[] }
  >;
  '/inventory/balances': WithQuery<
    paths['/inventory/balances'],
    {
      finishedItemId?: number;
      lotNo?: string;
      q?: string;
      lastTransactionDateFrom?: string;
      lastTransactionDateTo?: string;
    }
  >;
  '/logistics/material-lot-purchase-orders': WithQuery<
    paths['/logistics/material-lot-purchase-orders'],
    { expectedReceiptDateFrom?: string; expectedReceiptDateTo?: string }
  >;
  '/logistics/product-lot-splits': WithQuery<
    paths['/logistics/product-lot-splits'],
    { splitDateFrom?: string; splitDateTo?: string }
  >;
  '/logistics/print-labels': Read<PrintLabelQuery, PrintLabelPage>;
  '/app/tool-label-targets': Read<ToolLabelTargetQuery, ToolLabelTargetPage>;
  '/app/location-label-targets': Read<LocationLabelTargetQuery, LocationLabelTargetPage>;
  '/app/location-label-zones': Read<LocationLabelZoneQuery, LocationStockZoneList>;
  '/quality/inspection-requests': Read<InspectionRequestQuery, InspectionRequestPage>;
}
