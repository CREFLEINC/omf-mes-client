import type { components } from '@omf-mes/api-client';

import type { ProductionOrderFact, WorklistReasonCode, WorklistState } from './types';

type AutoPlanReason = components['schemas']['AutoPlanReason'];

export type ProcessState = WorklistState;

export type WorklistReason =
  AutoPlanReason | WorklistReasonCode | 'DRAFT_PLAN_PENDING' | 'PLAN_QTY_REMAINING';

export interface WorklistReasonItem {
  code: string;
  workOrderCount?: number;
}

export type ProcessStepKey = 'master' | 'plan' | 'assign' | 'release';

export interface WorklistDerived {
  state: ProcessState;
  reasons: WorklistReasonItem[];
}

export const deriveWorklistState = (
  order: Pick<ProductionOrderFact, 'statusCode' | 'autoPlan' | 'worklistState' | 'worklistReasons'>,
): WorklistDerived => {
  const autoPlan = order.autoPlan;
  const state: ProcessState =
    order.worklistState ??
    (order.statusCode === 'CANCELLED'
      ? 'CANCELLED'
      : autoPlan === null
        ? 'BEFORE_PLAN'
        : autoPlan.status === 'NEEDS_REVIEW'
          ? 'ACTION_REQUIRED'
          : 'RELEASE_PENDING');
  if (state !== 'ACTION_REQUIRED') return { state, reasons: [] };
  if (order.worklistReasons.length > 0) return { state, reasons: [...order.worklistReasons] };
  return { state, reasons: (autoPlan?.reasons ?? []).map((code) => ({ code })) };
};

export const REASON_STEP: Record<WorklistReason, ProcessStepKey> = {
  BOM_MISSING: 'master',
  ROUTING_MISSING: 'master',
  ROUTING_AMBIGUOUS: 'master',
  LINE_UNKNOWN: 'plan',
  PLAN_NOT_CONFIRMED: 'plan',
  DRAFT_PLAN_PENDING: 'plan',
  PLAN_QTY_REMAINING: 'plan',
  QTY_REMAINING: 'plan',
  AUTO_PLAN_RERUN_NEEDED: 'plan',
  NO_LIVE_WORK_ORDER: 'plan',
  WORK_ORDER_LINE_MISSING: 'assign',
  WORK_ORDER_LOCATION_MISSING: 'assign',
  LINE_PLANT_MISMATCH: 'assign',
};

export const WORKLIST_FILTERS = [
  'ALL',
  'BEFORE_PLAN',
  'ACTION_REQUIRED',
  'RELEASE_PENDING',
  'RELEASED',
  'CANCELLED',
] as const;
export type WorklistFilter = (typeof WORKLIST_FILTERS)[number];
export const isWorklistFilter = (value: string | null): value is WorklistFilter =>
  WORKLIST_FILTERS.some((state) => state === value);

export const DEFAULT_WORKLIST_FILTER: WorklistFilter = 'ALL';
