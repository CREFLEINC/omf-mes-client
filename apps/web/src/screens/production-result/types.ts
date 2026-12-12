import type { components } from '@omf-mes/api-client';

export type WorkOrder = components['schemas']['WorkOrder'];
export type Lot = components['schemas']['Lot'];
export type InspectionRequest = components['schemas']['InspectionRequest'];
export type ProductionResultCreate = components['schemas']['ProductionResultCreate'];
export type ProductionResult = components['schemas']['ProductionResult'];

export interface ResultDraft {
  goodQty: string;
  remarks: string;
}

export const emptyResultDraft: ResultDraft = { goodQty: '', remarks: '' };
