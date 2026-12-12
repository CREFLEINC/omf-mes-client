import type { components } from '@omf-mes/api-client';

export type OperationPolicy = components['schemas']['OperationPolicy'];
export type OperationPolicyEffective = components['schemas']['OperationPolicyEffective'];
export type PageMeta = components['schemas']['PageMeta'];
export type Mold = components['schemas']['Mold'];

export type PolicyCode = OperationPolicy['policyCode'];

export const POLICY_CODES = {
  enabled: 'SHOT_CONVERSION_ENABLED',
  ratio: 'SHOT_CONVERSION_RATIO',
} as const satisfies Record<string, PolicyCode>;

export const SCOPE_AXES = ['itemId', 'processId', 'plantId', 'businessUnitId'] as const;

export type ScopeAxis = (typeof SCOPE_AXES)[number];

export type ScopeValues = Record<ScopeAxis, string>;

export interface RatioFormValues {
  scope: ScopeValues;
  ratio: string;
  effectiveFrom: string;
  effectiveTo: string;
}

export interface PolicyFilters {
  effectiveOn: string;
}
