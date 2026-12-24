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
  /** 공정 마스터 「자재 확보 확인」(#2681) — 켜면 POP 이 자재가 모자란 작업 시작 · 실적 등록을 막는다. */
  materialReadyRequired: boolean;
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
