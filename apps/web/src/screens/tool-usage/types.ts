import type { components } from '@omf-mes/api-client';

export type Mold = components['schemas']['Mold'];
export type ToolUsage = components['schemas']['ToolUsage'];
export type ToolUsageCreate = components['schemas']['ToolUsageCreate'];
export type OperationPolicyEffective = components['schemas']['OperationPolicyEffective'];

export const DISPOSED_STATUS_CODE = 'DISPOSED';

export const COLLECTION_METHOD = {
  direct: 'DIRECT',
  converted: 'CONVERTED',
} as const;

export type CollectionMethod = (typeof COLLECTION_METHOD)[keyof typeof COLLECTION_METHOD];

export interface UsageDraft {
  method: CollectionMethod;
  shotCount: string;
  baseQty: string;
}

export const emptyUsageDraft: UsageDraft = {
  method: COLLECTION_METHOD.direct,
  shotCount: '',
  baseQty: '',
};
