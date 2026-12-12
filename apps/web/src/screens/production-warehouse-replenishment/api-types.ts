import type { components, paths } from '@omf-mes/api-client';

type Schemas = components['schemas'];
type QueryOf<P extends keyof paths> = paths[P] extends {
  get: { parameters: { query?: infer Q } };
}
  ? NonNullable<Q>
  : never;

export type MaterialIssueRequest = Schemas['MaterialIssueRequest'];
export type MaterialIssueRequestDetail = Schemas['MaterialIssueRequestDetailResponse'];
export type MaterialIssueRequestListQuery = QueryOf<'/logistics/material-issue-requests'>;
export type MaterialIssueCloseRemaining = Schemas['MaterialIssueCloseRemaining'];

export type ReplenishmentOriginCode = NonNullable<MaterialIssueRequest['replenishmentOriginCode']>;
export type ReplenishmentStatusCode = NonNullable<MaterialIssueRequest['replenishmentStatus']>;
export type ReplenishmentQtySummary = NonNullable<MaterialIssueRequest['qtySummary']>;
export type ReplenishmentGoodsIssue = NonNullable<MaterialIssueRequest['goodsIssues']>[number];

export type ReplenishmentRequestCreate = Schemas['ReplenishmentRequestCreate'];
export type ReplenishmentRequestCreated = Schemas['ReplenishmentRequestCreated'];

export type ReplenishmentItem = Schemas['ReplenishmentItem'];
export type ReplenishmentItemListQuery = QueryOf<'/logistics/replenishment-items'>;
export type ReplenishmentItemCreate = Schemas['ReplenishmentItemCreate'];
export type ReplenishmentItemUpdate = Schemas['ReplenishmentItemUpdate'];
export type ReplenishmentItemDeleted = Schemas['ReplenishmentItemDeleted'];

export type ReplenishmentSettings = Schemas['ReplenishmentSettings'];
export type ReplenishmentLastRun = NonNullable<Schemas['ReplenishmentWarehouseSetting']['lastRun']>;

export type ReplenishmentRun = Schemas['ReplenishmentRun'];

export type ReplenishmentAutoUpdate = Schemas['ReplenishmentAutoUpdate'];
export type ReplenishmentAutoStart = NonNullable<ReplenishmentAutoUpdate['start']>;
export type ReplenishmentAutoResult = Schemas['ReplenishmentAutoResult'];
export type ReplenishmentHistoryRow = Schemas['ReplenishmentHistoryRow'];
export type ReplenishmentRunResultCode = ReplenishmentRun['lines'][number]['resultCode'];

export type ReplenishmentArrival = Schemas['ReplenishmentArrival'];
export type ReplenishmentArrivalListQuery = QueryOf<'/logistics/replenishment-requests/arrivals'>;
export type ReplenishmentArrivalReceive = Schemas['ReplenishmentArrivalReceive'];

export type ShopfloorReceiptDetail = Schemas['ShopfloorReceiptDetailResponse'];
