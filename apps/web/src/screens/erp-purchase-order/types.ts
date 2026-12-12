import type { components } from '@omf-mes/api-client';

export type PurchaseOrder = components['schemas']['PurchaseOrder'];
export type PurchaseOrderListItem = components['schemas']['PurchaseOrderListItem'];
export type PurchaseOrderLine = components['schemas']['PurchaseOrderLine'];
export type PurchaseOrderDetail = components['schemas']['PurchaseOrderDetailResponse'];

export const FOREIGN_ORDER_TYPE = 'PO';

export const isForeignOrder = (order: PurchaseOrder): boolean =>
  order.erpOrderTypeCode === FOREIGN_ORDER_TYPE;

export interface PageMeta {
  page: number;
  size: number;
  total: number;
}

export interface PurchaseOrderListResult {
  items: PurchaseOrderListItem[];
  page: PageMeta;
}

export interface SelectOption {
  value: string;
  label: string;
}
