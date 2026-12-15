import type { components } from '@omf-mes/api-client';

type SalesOrderResponse = components['schemas']['SalesOrder'] & {
  shipStatusCode?: string | null;
};
type SalesOrderLineResponse = components['schemas']['SalesOrderLine'] & {
  cancelledAt?: string | null;
};
type ShipmentRequestResponse = components['schemas']['ShipmentRequest'];
export type ShipmentRequestCreate = components['schemas']['ShipmentRequestCreate'];
export type ShipmentRequestLineCreate = components['schemas']['ShipmentRequestLineCreate'];

export type PageMeta = components['schemas']['PageMeta'];

export interface SalesOrderView {
  salesOrderId: number;
  salesOrderNo: string;
  customerId: number;
  shipToPartnerId: number;
  orderDate: string;
  statusCode: string;
  shipStatusCode: string | null;
}

export const toSalesOrderView = (data: SalesOrderResponse): SalesOrderView => ({
  salesOrderId: data.salesOrderId,
  salesOrderNo: data.salesOrderNo,
  customerId: data.customerId,
  shipToPartnerId: data.shipToPartnerId,
  orderDate: data.orderDate,
  statusCode: data.statusCode,
  shipStatusCode: data.shipStatusCode ?? null,
});

export interface SalesOrderListResult {
  items: SalesOrderView[];
  page: PageMeta;
}

export interface SalesOrderLineView {
  salesOrderLineId: number;
  lineNo: number;
  itemId: number;
  orderedQty: number;
  uomId: number;
  shippedQty: number;
  assignedQty: number;
  erpStorageLocationCode: string | null;
  cancelledAt: string | null;
}

const toSalesOrderLineView = (data: SalesOrderLineResponse): SalesOrderLineView => ({
  salesOrderLineId: data.salesOrderLineId,
  lineNo: data.lineNo,
  itemId: data.itemId,
  orderedQty: data.orderedQty,
  uomId: data.uomId,
  shippedQty: data.shippedQty,
  assignedQty: data.assignedQty,
  erpStorageLocationCode: data.erpStorageLocationCode ?? null,
  cancelledAt: data.cancelledAt ?? null,
});

export interface SalesOrderDetailView {
  salesOrderId: number;
  salesOrderNo: string;
  customerId: number;
  shipToPartnerId: number;
  orderDate: string;
  statusCode: string;
  shipStatusCode: string | null;
  erpOrderTypeCode: string | null;
  lines: SalesOrderLineView[];
}

export const toSalesOrderDetailView = (data: SalesOrderResponse): SalesOrderDetailView => ({
  salesOrderId: data.salesOrderId,
  salesOrderNo: data.salesOrderNo,
  customerId: data.customerId,
  shipToPartnerId: data.shipToPartnerId,
  orderDate: data.orderDate,
  statusCode: data.statusCode,
  shipStatusCode: data.shipStatusCode ?? null,
  erpOrderTypeCode: data.erpOrderTypeCode ?? null,
  lines: (data.lines ?? []).map(toSalesOrderLineView),
});

export const isCancelledSalesOrder = (
  order: Pick<SalesOrderDetailView, 'statusCode' | 'shipStatusCode'>,
): boolean => order.statusCode === 'CANCELLED' || order.shipStatusCode === 'CANCELLED';

export type AssignmentMode = 'fromOrder' | 'standalone';

export interface ShipmentRequestLineDraft {
  key: string;
  salesOrderLineId: number | null;
  itemId: string;
  requestedQty: string;
  allocatedQty: string;
  uomId: string;
  shippingInspectionRequired: boolean;
  /** 사용자가 「검사」를 직접 바꿨다 — 없으면 품목의 OQC 기준 판정으로 기본값을 정한다(omf-all-around#496). */
  inspectionTouched?: true;
  warehouseId: string;
  warehouseFilled: boolean;
  warehouseCleared: boolean;
  splitOf: string | null;
  salesOrderLineNo: number | null;
  erpStorageLocationCode: string | null;
}

export interface CreatedShipmentRequestView {
  shipmentRequestNo: string;
  statusCode: string;
  lineCount: number;
}

export const toCreatedShipmentRequestView = (
  data: ShipmentRequestResponse,
): CreatedShipmentRequestView => ({
  shipmentRequestNo: data.shipmentRequestNo,
  statusCode: data.statusCode,
  lineCount: data.lines?.length ?? 0,
});

export interface LookupEntry {
  value: string;
  label: string;
  isActive: boolean;
}

export interface SelectOption {
  value: string;
  label: string;
}
