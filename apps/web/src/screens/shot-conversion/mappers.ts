import type { components } from '@omf-mes/api-client';

import { emptyScope } from './options';
import { parseRatio } from './ratio-validation';
import {
  SCOPE_AXES,
  POLICY_CODES,
  type OperationPolicy,
  type RatioFormValues,
  type ScopeValues,
} from './types';

type OperationPolicyCreate = components['schemas']['OperationPolicyCreate'];
type OperationPolicyUpdate = components['schemas']['OperationPolicyUpdate'];

const axisId = (value: string): number | null => {
  if (value === '') return null;

  const parsed = Number(value);

  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
};

export const scopeFrom = (policy: OperationPolicy): ScopeValues => {
  const scope: ScopeValues = { ...emptyScope };

  for (const axis of SCOPE_AXES) {
    const value = policy[axis];

    scope[axis] = value === null || value === undefined ? '' : String(value);
  }

  return scope;
};

export const formValuesFrom = (policy: OperationPolicy): RatioFormValues => ({
  scope: scopeFrom(policy),
  ratio:
    policy.valueNumeric === null || policy.valueNumeric === undefined
      ? ''
      : String(policy.valueNumeric),
  effectiveFrom: policy.effectiveFrom,
  effectiveTo: policy.effectiveTo ?? '',
});

export const toRatioCreate = (values: RatioFormValues): OperationPolicyCreate => ({
  policyCode: POLICY_CODES.ratio,
  valueNumeric: parseRatio(values.ratio),
  itemId: axisId(values.scope.itemId),
  processId: axisId(values.scope.processId),
  plantId: axisId(values.scope.plantId),
  businessUnitId: axisId(values.scope.businessUnitId),
  effectiveFrom: values.effectiveFrom,
  effectiveTo: values.effectiveTo === '' ? null : values.effectiveTo,
});

export const toRatioUpdate = (values: RatioFormValues): OperationPolicyUpdate => ({
  valueNumeric: parseRatio(values.ratio),
  valueText: null,
  valueBoolean: null,
  effectiveFrom: values.effectiveFrom,
  effectiveTo: values.effectiveTo === '' ? null : values.effectiveTo,
});
