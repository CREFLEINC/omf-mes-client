import type {
  components,
  InboundLotProgressForward,
  paths,
  PurchaseOrderLineListItemForward,
  ReceivingInboundLot,
} from '@omf-mes/api-client';

export type PageMeta = components['schemas']['PageMeta'];

export type InboundScheduleLine = PurchaseOrderLineListItemForward;

export type { ReceivingInboundLot };

export type ReceiptStatusCode = InboundScheduleLine['receiptStatusCode'];

export type InboundScheduleListResult = Omit<
  paths['/logistics/purchase-order-lines']['get']['responses'][200]['content']['application/json'],
  'items'
> & { items: InboundScheduleLine[] };

export type PurchaseOrderSummary = components['schemas']['PurchaseOrderListItem'];

export type InboundStageCode = components['schemas']['InboundLotProgress']['stageCode'];

export type InboundStageGroup = NonNullable<PurchaseOrderSummaryQuery['inboundStage']>;

export type InboundStageCounts = Partial<Record<InboundStageGroup, number>>;

export type InboundNextActionCode = NonNullable<
  components['schemas']['InboundLotProgress']['nextActionCode']
>;

export type InboundLotProgress = Omit<InboundLotProgressForward, 'stageCode'> & {
  stageCode: InboundStageCode | string;
};

export type IssuedLotProgress = InboundLotProgress & { lotId: number; lotNo: string };

export interface InboundProgressResult {
  items: InboundLotProgress[];
}

export type InboundStageCountsResult = components['schemas']['InboundStageCountResponse'];

export interface PurchaseOrderSummaryListResult {
  items: PurchaseOrderSummary[];
  page: PageMeta;
}

export type PurchaseOrderSummaryQuery = NonNullable<
  paths['/logistics/purchase-orders']['get']['parameters']['query']
>;

export type OrderSortKey =
  | 'overdue'
  | 'expectedReceiptDate'
  | 'purchaseOrderNo'
  | 'inboundStage'
  | 'supplierName'
  | 'openLineCount'
  | 'orderDate';

export interface OrderSort {
  key: OrderSortKey;
  direction: 'ascending' | 'descending';
}

export type OrderSortParam = `${OrderSortKey},${'asc' | 'desc'}`;

export interface LookupEntry {
  value: string;
  label: string;
  isActive: boolean;
  code?: string;
  name?: string;
}

export interface SelectOption {
  value: string;
  label: string;
}
