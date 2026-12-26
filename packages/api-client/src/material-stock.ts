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

type BalancesPath = paths['/inventory/balances'];
type BalancesGet = BalancesPath['get'];

export interface MaterialStockPaths {
  '/inventory/material-stocks': Read<MaterialStockQuery, MaterialStockPage>;
  '/inventory/transaction-lines': Read<InventoryTransactionLineQuery, InventoryTransactionLinePage>;
  '/planning/boms:where-used': Read<
    { plantId: number; componentItemId: number },
    { items: BomWhereUsedItem[] }
  >;
  '/inventory/balances': Omit<BalancesPath, 'get'> & {
    get: Omit<BalancesGet, 'parameters'> & {
      parameters: Omit<BalancesGet['parameters'], 'query'> & {
        query?: NonNullable<BalancesGet['parameters']['query']> & {
          finishedItemId?: number;
          includeUnstocked?: boolean;
          lotNo?: string;
          q?: string;
        };
      };
    };
  };
}
