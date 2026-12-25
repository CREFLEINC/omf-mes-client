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
  counts: { all: number; none: number; short: number; enough: number; notRequired: number };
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

export type InventoryBalanceWithUnstocked = components['schemas']['InventoryBalance'] & {
  unstocked?: boolean;
};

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
type BalancesOk = BalancesGet['responses'][200]['content']['application/json'];

export interface MaterialStockPaths {
  '/inventory/material-stocks': Read<MaterialStockQuery, MaterialStockPage>;
  '/planning/boms:where-used': Read<
    { plantId: number; componentItemId: number },
    { items: BomWhereUsedItem[] }
  >;
  '/inventory/balances': Omit<BalancesPath, 'get'> & {
    get: Omit<BalancesGet, 'parameters' | 'responses'> & {
      parameters: Omit<BalancesGet['parameters'], 'query'> & {
        query?: NonNullable<BalancesGet['parameters']['query']> & {
          finishedItemId?: number;
          includeUnstocked?: boolean;
          q?: string;
        };
      };
      responses: Omit<BalancesGet['responses'], 200> & {
        200: Json<Omit<BalancesOk, 'items'> & { items: InventoryBalanceWithUnstocked[] }>;
      };
    };
  };
}
