import type { OperationPolicy } from './types';

export type EnabledState = 'on' | 'off' | 'unset';

export const globalPolicy = (policies: readonly OperationPolicy[]): OperationPolicy | null =>
  policies.find(
    (policy) =>
      (policy.itemId ?? null) === null &&
      (policy.processId ?? null) === null &&
      (policy.plantId ?? null) === null &&
      (policy.businessUnitId ?? null) === null,
  ) ?? null;

export const enabledState = (policies: readonly OperationPolicy[]): EnabledState => {
  const policy = globalPolicy(policies);

  if (policy === null) return 'unset';

  const value = policy.valueBoolean;

  if (value === null || value === undefined) return 'unset';

  return value ? 'on' : 'off';
};

export const warnsNoRatio = (state: EnabledState, ratioCount: number | null): boolean =>
  state === 'on' && ratioCount === 0;
