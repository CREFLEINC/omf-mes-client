import type { components, paths } from '@omf-mes/api-client';

type ContractProductionOrder = components['schemas']['ProductionOrder'];

export type ErpProductionOrder = Omit<ContractProductionOrder, 'lastChange'> & {
  plannedStartDate?: string;
  erpOperationNo?: string;
  erpStorageLocationCode?: string;
  erpReworkFlag?: string;
  progressStatusCode?: string | null;
};

type ContractListQuery = NonNullable<
  paths['/planning/production-orders']['get']['parameters']['query']
>;

export type ErpProductionOrderListQuery = Pick<
  ContractListQuery,
  'q' | 'itemId' | 'statusCode' | 'page' | 'size'
> & {
  plannedStartDateFrom?: string;
  plannedStartDateTo?: string;
  progress?: 'OPEN' | 'COMPLETED';
};

export interface PageMeta {
  page: number;
  size: number;
  total: number;
}

export interface ErpProductionOrderListResult {
  items: ErpProductionOrder[];
  page: PageMeta;
}

export interface SelectOption {
  value: string;
  label: string;
}
