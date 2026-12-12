import type { Mold, OperationPolicyEffective } from './types';

export const TOOL_CODE = 'MLD-0207';

export const makeTool = (patch: Partial<Mold> = {}): Mold => ({
  moldId: 1001,
  plantId: 1,
  moldCode: TOOL_CODE,
  moldName: '하우징 상부 금형',
  toolTypeCode: 'MOLD',
  cavityCount: 4,
  activeCavityCount: 4,
  activeCavityReason: null,
  guaranteedShotCount: 500000,
  currentShotCount: 412300,
  statusCode: 'IN_SERVICE',
  isActive: true,
  pmTriggerTypeCode: 'NONE',
  ...patch,
});

export const moldListResponse = (items: Mold[]) => ({
  items,
  page: { page: 1, size: 20, total: items.length },
});

export const effectivePolicy = (
  policyCode: OperationPolicyEffective['policyCode'],
  patch: Partial<OperationPolicyEffective> = {},
): OperationPolicyEffective => ({
  policyCode,
  resolved: true,
  ...patch,
});

export const conversionOnPolicies = {
  enabled: effectivePolicy('SHOT_CONVERSION_ENABLED', { valueBoolean: true }),
  ratio: effectivePolicy('SHOT_CONVERSION_RATIO', { valueNumeric: 2.5 }),
};

export const unresolvedPolicies = {
  enabled: effectivePolicy('SHOT_CONVERSION_ENABLED', { resolved: false }),
  ratio: effectivePolicy('SHOT_CONVERSION_RATIO', { resolved: false }),
};
