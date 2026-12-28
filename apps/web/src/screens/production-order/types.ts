import { messages } from '@omf-mes/i18n';
import type { components } from '@omf-mes/api-client';

import type { NamedWarehouse } from '../work-order/in-process-warehouse';

type ProductionOrderAutoPlan = NonNullable<components['schemas']['ProductionOrderAutoPlan']>;

type ProductionOrder = components['schemas']['ProductionOrder'];

export type WorklistState = NonNullable<ProductionOrder['worklistState']>;
export type WorklistReasonEntry = NonNullable<ProductionOrder['worklistReasons']>[number];
export type WorklistReasonCode = WorklistReasonEntry['code'];

export interface PageMeta {
  page: number;
  size: number;
  total: number;
}

export type AutoWorkOrderStateCode = 'RUNNING' | 'FAILED';

export interface UnconfirmPlansBlock {
  code: string;
  message: string;
}

export interface ProductionOrderFact {
  canUnconfirmPlans?: boolean;
  unconfirmPlansBlock?: UnconfirmPlansBlock;
  productionOrderId: number;
  productionOrderNo: string;
  erpOrderNo: string | null;
  isMesInternal?: boolean;
  versionNo?: number;
  parentProductionOrderId: number | null;
  bomLevel: number;
  businessUnitId: number | null;
  plantId: number | null;
  itemId: number;
  orderQty: number;
  confirmedPlanQty?: number | null;
  draftPlanQty?: number | null;
  remainingQty?: number | null;
  producedQty?: number;
  openWorkOrderQty?: number;
  writtenOffQty?: number;
  uomId: number;
  dueDate: string | null;
  plannedStartDate?: string | null;
  erpStorageLocationCode?: string;
  erpStorageWarehouse?: NamedWarehouse;
  inProcessWarehouse?: NamedWarehouse;
  statusCode: string;
  remarks: string | null;
  expandedWorkOrderCount: number | null;
  plannedWorkOrderCount: number | null;
  autoPlan: ProductionOrderAutoPlan | null;
  worklistState: WorklistState | null;
  worklistReasons: WorklistReasonEntry[];
  releasePendingWorkOrderCount: number | null;
  liveWorkOrderCount: number | null;
  autoWorkOrderStateCode?: AutoWorkOrderStateCode;
  autoWorkOrderErrorText?: string;
}

export function displayErpOrderNo(order: {
  productionOrderNo: string;
  isMesInternal?: boolean;
  erpOrderNo?: string | null;
}): string {
  return order.isMesInternal
    ? order.erpOrderNo || messages.erpWorkOrderFlow.internalOrder.notLinked
    : order.productionOrderNo;
}

export interface ProductionOrderListResponse {
  items: ProductionOrderFact[];
  page: PageMeta;
}

export interface SelectOption {
  value: string;
  label: string;
}
