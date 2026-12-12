import { messages } from '@omf-mes/i18n';

import { lookupDisplayLabelWithInactive, type LookupSource } from '../../patterns/lookup-display';
import type { LookupEntry } from './queries';
import { SCOPE_AXES, type OperationPolicy, type ScopeAxis } from './types';

const t = messages.shotConversion;

export type ScopeLookups = Record<ScopeAxis, LookupSource<LookupEntry>>;

export const axisValue = (policy: OperationPolicy, axis: ScopeAxis): number | null =>
  policy[axis] ?? null;

export const specifiedAxes = (policy: OperationPolicy): ScopeAxis[] =>
  SCOPE_AXES.filter((axis) => axisValue(policy, axis) !== null);

export const narrowestAxis = (policy: OperationPolicy): ScopeAxis | null =>
  specifiedAxes(policy)[0] ?? null;

export const scopeText = (policy: OperationPolicy, lookups: ScopeLookups): string => {
  const axes = specifiedAxes(policy);

  if (axes.length === 0) return t.scope.all;

  return axes
    .map((axis) => {
      const value = String(axisValue(policy, axis));

      return t.scope.entry(t.scope[axis], lookupDisplayLabelWithInactive(lookups[axis], value));
    })
    .join(t.scope.join);
};

export const periodText = (policy: OperationPolicy): string =>
  policy.effectiveTo === null || policy.effectiveTo === undefined || policy.effectiveTo === ''
    ? t.period.open(policy.effectiveFrom)
    : t.period.closed(policy.effectiveFrom, policy.effectiveTo);

export const isEnded = (policy: OperationPolicy, today: string): boolean => {
  const to = policy.effectiveTo;

  return to !== null && to !== undefined && to !== '' && to < today;
};

export const formulaText = (policy: OperationPolicy): string | null => {
  const ratio = policy.valueNumeric;

  return ratio === null || ratio === undefined ? null : t.formula(ratio);
};

export const scopeLevelText = (policy: OperationPolicy): string => {
  const axis = narrowestAxis(policy);

  return axis === null ? t.scope.all : t.scope[axis];
};

export const scopeTargetText = (policy: OperationPolicy, lookups: ScopeLookups): string =>
  specifiedAxes(policy)
    .map((axis) => lookupDisplayLabelWithInactive(lookups[axis], String(axisValue(policy, axis))))
    .join(t.scope.join);

export type PolicyStatus = 'planned' | 'active' | 'ended';

export const policyStatus = (policy: OperationPolicy, today: string): PolicyStatus => {
  if (isEnded(policy, today)) return 'ended';

  return policy.effectiveFrom > today ? 'planned' : 'active';
};

export type ScopeFilter = '' | 'ALL' | ScopeAxis;

export const matchesScopeFilter = (policy: OperationPolicy, filter: ScopeFilter): boolean => {
  if (filter === '') return true;

  const axis = narrowestAxis(policy);

  return filter === 'ALL' ? axis === null : axis === filter;
};
