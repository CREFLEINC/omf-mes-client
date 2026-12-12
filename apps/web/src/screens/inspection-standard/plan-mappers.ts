import type { components, InspectionPlanCreateForward } from '@omf-mes/api-client';

import type { InspectionPlan, PlanFormValues } from './types';

type InspectionPlanUpdateForward = components['schemas']['InspectionPlanUpdate'];

type InspectionPlanCreate = InspectionPlanCreateForward & {
  defaultSkip?: boolean;
};
type InspectionPlanUpdate = InspectionPlanUpdateForward;

const optionalIdToText = (value: number | null | undefined): string =>
  value === null || value === undefined ? '' : String(value);

const textToOptionalId = (value: string): number | null => (value === '' ? null : Number(value));

export const planToFormValues = (plan: InspectionPlan): PlanFormValues => ({
  inspectionPlanCode: plan.inspectionPlanCode,
  inspectionPlanName: plan.inspectionPlanName,
  inspectionTypeCode: plan.inspectionTypeCode,
  itemId: optionalIdToText(plan.itemId),
  processId: optionalIdToText(plan.processId),
  routingId: optionalIdToText(plan.routingId),
  defaultSkip: plan.defaultSkip ?? plan.pqcSkipAllowed ?? false,
  rohsFlag: typeof plan.rohsFlag === 'boolean' ? plan.rohsFlag : null,
});

export const emptyPlanFormValues = (): PlanFormValues => ({
  inspectionPlanCode: '',
  inspectionPlanName: '',
  inspectionTypeCode: '',
  itemId: '',
  processId: '',
  routingId: '',
  defaultSkip: false,
  rohsFlag: null,
});

export const toPlanUpdate = (values: PlanFormValues): InspectionPlanUpdate => ({
  inspectionPlanCode: values.inspectionPlanCode.trim(),
  inspectionPlanName: values.inspectionPlanName.trim(),
  inspectionTypeCode: values.inspectionTypeCode,
  itemId: textToOptionalId(values.itemId),
  processId: textToOptionalId(values.processId),
  routingId: textToOptionalId(values.routingId),
  defaultSkip: values.defaultSkip,
  ...(values.rohsFlag === null ? {} : { rohsFlag: values.rohsFlag }),
});

export const toPlanCreate = (values: PlanFormValues): InspectionPlanCreate => {
  const { inspectionPlanCode, rohsFlag: _rohs, ...rest } = toPlanUpdate(values);
  void _rohs;
  return inspectionPlanCode === '' ? rest : { ...rest, inspectionPlanCode };
};

export const isSamePlanValues = (a: PlanFormValues, b: PlanFormValues): boolean =>
  a.inspectionPlanCode === b.inspectionPlanCode &&
  a.inspectionPlanName === b.inspectionPlanName &&
  a.inspectionTypeCode === b.inspectionTypeCode &&
  a.itemId === b.itemId &&
  a.processId === b.processId &&
  a.routingId === b.routingId &&
  a.defaultSkip === b.defaultSkip &&
  a.rohsFlag === b.rohsFlag;
