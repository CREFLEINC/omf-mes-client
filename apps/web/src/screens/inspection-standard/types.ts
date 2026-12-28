import type { components, InspectionPlanVersionForward } from '@omf-mes/api-client';

type InspectionPlanForward = components['schemas']['InspectionPlan'];

export type InspectionPlan = InspectionPlanForward & {
  /** 가장 최근 판의 상태(판이 없으면 null) — 목록 응답에만 있다. */
  latestVersionStatusCode?: string | null;
};
export type InspectionPlanVersion = InspectionPlanVersionForward;
export type InspectionItemSpec = components['schemas']['InspectionItemSpec'];
export type PageMeta = components['schemas']['PageMeta'];

export interface PlanFilters {
  hasXrf?: boolean;
  q: string;
  inspectionTypeCode: string;
  itemId: string;
  includeInactive: boolean;
  inactiveOnly: boolean;
  versionStatus: '' | 'draft' | 'confirmed' | 'obsolete';
}

export interface PlanFormValues {
  inspectionPlanCode: string;
  inspectionPlanName: string;
  inspectionTypeCode: string;
  itemId: string;
  processId: string;
  routingId: string;
  defaultSkip: boolean;
  rohsFlag: boolean | null;
}

export interface VersionFormValues {
  effectiveFrom: string;
  effectiveTo: string;
  samplingMethodCode: string;
  samplingRatio: string;
  samplingQty: string;
  aqlValue: string;
  aqlInspectionLevelCode: string;
  acceptanceNumber: string;
  rejectionNumber: string;
  guideText: string;
  inspectionMethodText: string | null;
}

export interface ItemDraft {
  draftId: string;
  inspectionItemSpecId: number | null;
  inspectionItemCode: string;
  inspectionItemName: string;
  dataTypeCode: string;
  xrfMaterialId: string;
  uomId: string;
  targetValue: string;
  lowerLimit: string;
  upperLimit: string;
  measurementCount: string;
  inspectionMethodCode: string;
  defaultInspectionEquipmentId: string;
  requiredFlag: boolean;
  automaticJudgment: boolean;
}

export interface LookupEntry {
  value: string;
  label: string;
  isActive: boolean;
}

export interface SelectOption {
  value: string;
  label: string;
}
