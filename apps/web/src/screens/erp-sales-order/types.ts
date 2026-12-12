import type { components } from '@omf-mes/api-client';

export type SalesOrderLine = components['schemas']['SalesOrderLine'] & SalesOrderLineErpFields;
export type SalesOrder = Omit<components['schemas']['SalesOrder'], 'lines'> &
  SalesOrderErpFields &
  SalesOrderProgressFields & { lines?: SalesOrderLine[] };

export interface SalesOrderErpFields {
  erpOrderTypeCode?: string | null;
  erpMovementTypeCode?: string | null;
  erpSalesGroupCode?: string | null;
}

export interface SalesOrderProgressFields {
  shipStatusCode?: string | null;
  lineCount?: number | null;
  openLineCount?: number | null;
}

export interface SalesOrderLineErpFields {
  erpStorageLocationCode?: string | null;
  cancelledAt?: string | null;
}

export interface PageMeta {
  page: number;
  size: number;
  total: number;
}

export interface SalesOrderListResult {
  items: SalesOrder[];
  page: PageMeta;
}

export interface SelectOption {
  value: string;
  label: string;
}
