import type { Json, NoParameters, Op } from './forward-contract';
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
  | 'openPurchaseQty'
  | 'lastTransactionAt'
  | 'shortageQty'
  | 'producibleQty';

export interface MaterialStockQuery {
  plantId: number;
  warehouseId?: number;
  itemTypeCode?: string[];
  finishedItemId?: number;
  productionQty?: number;
  q?: string;
  status?: MaterialStockStatusCode;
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

type ErrorBody = Json<components['schemas']['ErrorResponse']>;
type ReadErrors = { 400: ErrorBody; 401: ErrorBody; 403: ErrorBody };

type Read<Query, Result> = {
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

type WithQuery<Path extends { get: { parameters: { query?: unknown } } }, Extra> = Omit<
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

export interface MaterialStockPaths {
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
  '/production/material-returns/work-orders': WithQuery<
    paths['/production/material-returns/work-orders'],
    { lastIssuedDateFrom?: string; lastIssuedDateTo?: string }
  >;
  '/logistics/product-lot-splits': WithQuery<
    paths['/logistics/product-lot-splits'],
    { splitDateFrom?: string; splitDateTo?: string }
  >;
  '/quality/inspection-requests': Read<InspectionRequestQuery, InspectionRequestPage>;
}
