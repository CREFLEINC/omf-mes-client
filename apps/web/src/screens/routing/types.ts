import type { components } from '@omf-mes/api-client';

export type Routing = components['schemas']['Routing'];
export type RoutingOperation = components['schemas']['RoutingOperation'];
export type Item = components['schemas']['Item'];
export type Process = components['schemas']['Process'];
export type ProcessDetailResponse = components['schemas']['ProcessDetailResponse'];

export interface ProcessFilters {
  q: string;
  processTypeCode: string;
  activeState: ProcessActiveState;
}

export type ProcessActiveState = 'ACTIVE' | 'INACTIVE' | '';

export interface ProcessFormValues {
  processCode: string;
  processName: string;
  nameVi: string;
  processTypeCode: string;
}

export interface ItemFilters {
  q: string;
  onlyWithoutRouting: boolean;
  latestStatus: LatestRoutingStatus | '';
  includeNoBom: boolean;
}

export type LatestRoutingStatus = 'DRAFT' | 'CONFIRMED' | 'OBSOLETE';

export interface RoutingHeaderFormValues {
  routingCode: string;
  effectiveFrom: string;
  effectiveTo: string;
}

export interface OperationDraft {
  draftId: string;
  routingOperationId: number | null;
  processId: string;
  operationName: string;
  mesManaged: boolean;
  materialInputManaged: boolean;
  productionResultManaged: boolean;
  inspectionManaged: boolean;
  outputLotRequired: boolean;
  equipmentRequired: boolean;
  moldRequired: boolean;
  isOutsourced: boolean;
  standardCycleTimeSec: string;
  standardYieldRate: string;
}

export interface LookupEntry {
  value: string;
  label: string;
  isActive: boolean;
  plantId?: number;
}

export interface SelectOption {
  value: string;
  label: string;
}
