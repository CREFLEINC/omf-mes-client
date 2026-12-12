import type { OperationPolicyEffective } from './types';

export type ConversionState =
  | { kind: 'loading' }
  | { kind: 'off' }
  | { kind: 'unset' }
  | { kind: 'ready'; ratio: number };

const resolvedNumber = (policy: OperationPolicyEffective | undefined): number | null => {
  if (policy === undefined || !policy.resolved) return null;

  const value = policy.valueNumeric;

  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
};

const resolvedBoolean = (policy: OperationPolicyEffective | undefined): boolean | null => {
  if (policy === undefined || !policy.resolved) return null;

  return typeof policy.valueBoolean === 'boolean' ? policy.valueBoolean : null;
};

export interface ConversionPolicies {
  enabled: OperationPolicyEffective | undefined;
  ratio: OperationPolicyEffective | undefined;
  isLoading: boolean;
}

export const conversionState = ({
  enabled,
  ratio,
  isLoading,
}: ConversionPolicies): ConversionState => {
  if (isLoading) return { kind: 'loading' };

  if (resolvedBoolean(enabled) === false) return { kind: 'off' };

  const value = resolvedNumber(ratio);

  if (resolvedBoolean(enabled) === null || value === null) return { kind: 'unset' };

  return { kind: 'ready', ratio: value };
};

export const convertedShots = (baseQty: number, ratio: number): number =>
  Math.round(baseQty * ratio);
