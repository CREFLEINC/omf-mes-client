import type { Json, NoParameters, Op } from './forward-contract';
import type { components } from './generated/api';
import type { Read } from './material-stock';

export type InOutDirection = 'IN' | 'OUT';

export type InOutCounterpart =
  | 'WAREHOUSE'
  | 'SUPPLIER'
  | 'PRODUCTION'
  | 'PRODUCTION_RETURN'
  | 'SHIPMENT'
  | 'SUPPLIER_RETURN'
  | 'DISPOSAL'
  | 'ADJUSTMENT'
  | 'DIRECT_REGISTRATION'
  | 'OTHER';

export interface WarehouseInOut {
  inventoryTransactionLineId: number;
  occurredAt: string;
  transactionTypeCode: string;
  documentNo: string;
  documentCount: number;
  itemId: number;
  itemCode: string;
  itemName: string;
  itemSpec: string | null;
  qty: number;
  uomCode: string;
  lotCount: number;
  counterpartTypeCode: InOutCounterpart;
  counterpartWarehouseId: number | null;
  counterpartWarehouseCode: string | null;
  cancelled: boolean;
}

export interface WarehouseInOutLot {
  inventoryTransactionLineId: number;
  documentNo: string;
  lotId: number | null;
  lotNo: string | null;
  qty: number;
  uomCode: string;
  locationId: number;
  locationCode: string;
  locationName: string;
  locationAliasName: string | null;
}

export interface WarehouseInOutQuery {
  warehouseId: number;
  directionCode: InOutDirection;
  dateFrom: string;
  dateTo: string;
  itemQuery?: string;
  page?: number;
  size?: number;
}

type ErrorBody = Json<components['schemas']['ErrorResponse']>;

export interface WarehouseInOutPaths {
  '/inventory/warehouse-in-outs': Read<
    WarehouseInOutQuery,
    { items: WarehouseInOut[]; page: components['schemas']['PageMeta'] }
  >;
  '/inventory/warehouse-in-outs/{inventoryTransactionLineId}/lots': {
    parameters: NoParameters;
    get: Op<
      {
        query: { warehouseId: number; directionCode: InOutDirection };
        header?: never;
        path: { inventoryTransactionLineId: number };
        cookie?: never;
      },
      never,
      {
        200: Json<{ items: WarehouseInOutLot[] }>;
        400: ErrorBody;
        401: ErrorBody;
        403: ErrorBody;
        404: ErrorBody;
      }
    >;
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
}
