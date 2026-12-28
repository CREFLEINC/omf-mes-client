import type { Json } from './forward-contract';
import type { components, paths } from './generated/api';
import type { Read, WithQuery } from './material-stock';
import type { InboundLotMaterialLot } from './schemas-005';

type Schemas = components['schemas'];
type ListBody<Path> = Path extends {
  get: { responses: { 200: { content: { 'application/json': infer Body } } } };
}
  ? Body
  : never;
type RowOf<Path> = ListBody<Path> extends { items: (infer Row)[] } ? Row : never;

/** 목록 조회에 질의 칸과 줄의 칸을 더한다. */
type WithRows<
  Path extends { get: { parameters: { query?: unknown }; responses: { 200: unknown } } },
  Query,
  Extra,
> = Omit<WithQuery<Path, Query>, 'get'> & {
  get: Omit<WithQuery<Path, Query>['get'], 'responses'> & {
    responses: Omit<Path['get']['responses'], 200> & {
      200: Json<Omit<ListBody<Path>, 'items'> & { items: (RowOf<Path> & Extra)[] }>;
    };
  };
};

export type GoodsIssueListed = Schemas['GoodsIssue'] & {
  approvalStatusCode?: string | null;
  lines?: Schemas['GoodsIssueLine'][];
};

export type InventoryAdjustmentListed = Schemas['InventoryAdjustment'] & {
  approvalStatusCode?: string | null;
  lines?: Schemas['InventoryAdjustmentLine'][];
};

export type WorkOrderListed = Omit<Schemas['WorkOrder'], 'validation'> & {
  validation?: Schemas['ValidationSummary'] & { findings?: Schemas['ValidationFinding'][] };
};

export type PartnerListed = Schemas['Partner'] & { roleTypeCodes?: string[] };

export type DefectCodeListed = Schemas['DefectCode'] & {
  referenceCount?: number;
  referenceCountCapped?: boolean;
  processes?: Schemas['DefectCodeProcess'][];
};

export type ReturnWorkOrderListed = Schemas['MaterialReturnWorkOrder'] & {
  lots?: Schemas['MaterialReturnWorkOrderLot'][];
};

export type DispositionDecisionListed = Schemas['DispositionDecision'] & {
  matchedLotIds?: number[];
};

export type InboundLotListed = Schemas['InboundLot'] & {
  lots?: InboundLotMaterialLot[];
  events?: Schemas['InboundLotEvent'][];
};

type InboundLotsPath = paths['/logistics/inbound-lots'];
type InboundLotsQuery = InboundLotsPath['get']['parameters']['query'];

export interface ListExtraPaths {
  '/mdm/locations': WithQuery<
    paths['/mdm/locations'],
    { locationIds?: number[]; withAncestors?: boolean }
  >;
  '/mdm/partners': WithRows<paths['/mdm/partners'], unknown, { roleTypeCodes?: string[] }>;
  '/trace/lots': WithQuery<paths['/trace/lots'], { lotIds?: number[] }>;
  '/quality/defect-codes': WithRows<
    paths['/quality/defect-codes'],
    { withUsage?: boolean },
    Pick<DefectCodeListed, 'referenceCount' | 'referenceCountCapped' | 'processes'>
  >;
  '/quality/disposition-decisions': WithRows<
    paths['/quality/disposition-decisions'],
    { lotIds?: number[] },
    { matchedLotIds?: number[] }
  >;
  '/planning/routings': Omit<paths['/planning/routings'], 'get'> & {
    get: Omit<paths['/planning/routings']['get'], 'parameters'> & {
      parameters: Omit<paths['/planning/routings']['get']['parameters'], 'query'> & {
        query: Omit<paths['/planning/routings']['get']['parameters']['query'], 'itemId'> & {
          itemId?: number;
          itemIds?: number[];
        };
      };
    };
  };
  '/logistics/goods-issues': WithRows<
    paths['/logistics/goods-issues'],
    { lotIds?: number[]; withLines?: boolean },
    Pick<GoodsIssueListed, 'approvalStatusCode' | 'lines'>
  >;
  '/logistics/inbound-lots': Read<
    Omit<InboundLotsQuery, 'plantId'> & {
      plantId?: number;
      inboundLotIds?: number[];
      withDetail?: boolean;
    },
    { items: InboundLotListed[]; page: Schemas['PageMeta'] }
  >;
  '/logistics/material-issue-requests': WithQuery<
    paths['/logistics/material-issue-requests'],
    { workOrderIds?: number[] }
  >;
  '/inventory/adjustments': WithRows<
    paths['/inventory/adjustments'],
    { withLines?: boolean },
    Pick<InventoryAdjustmentListed, 'approvalStatusCode' | 'lines'>
  >;
  '/production/material-returns/work-orders': WithRows<
    paths['/production/material-returns/work-orders'],
    { lastIssuedDateFrom?: string; lastIssuedDateTo?: string; withLots?: boolean },
    { lots?: Schemas['MaterialReturnWorkOrderLot'][] }
  >;
  '/production/work-orders': WithRows<
    paths['/production/work-orders'],
    { workOrderIds?: number[] },
    Pick<WorkOrderListed, 'validation'>
  >;
  '/production/work-order-material-requirements': Read<
    { workOrderIds: number[] },
    { items: { workOrderId: number; items: Schemas['WorkOrderMaterialRequirement'][] }[] }
  >;
}
