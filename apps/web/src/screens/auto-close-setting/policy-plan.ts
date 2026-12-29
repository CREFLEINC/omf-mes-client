import type { components } from '@omf-mes/api-client';

type OperationPolicy = components['schemas']['OperationPolicy'];

export const INBOUND_POLICY_CODE = 'INBOUND_LOT_AUTO_FINALIZE_DAYS' as const;
export const WORK_ORDER_POLICY_CODE = 'WORK_ORDER_AUTO_FINALIZE_DAYS' as const;

export interface PolicySetting {
  enabled: boolean;
  startDate: string | null;
}

export type PolicyWrite =
  | { kind: 'create'; enabled: boolean; effectiveFrom: string }
  | { kind: 'update'; policy: OperationPolicy; enabled: boolean; effectiveFrom: string };

export const plantPolicies = (
  policies: readonly OperationPolicy[],
  policyCode: OperationPolicy['policyCode'],
  plantId: number,
): OperationPolicy[] =>
  policies
    .filter(
      (policy) =>
        policy.policyCode === policyCode &&
        policy.plantId === plantId &&
        (policy.itemId ?? null) === null &&
        (policy.processId ?? null) === null,
    )
    .sort((left, right) => right.effectiveFrom.localeCompare(left.effectiveFrom));

const isEnabled = (policy: OperationPolicy): boolean => (policy.valueNumeric ?? 0) > 0;

export const settingOf = (
  latest: OperationPolicy | undefined,
  defaultEnabled: boolean,
): PolicySetting => {
  if (latest === undefined) return { enabled: defaultEnabled, startDate: null };
  const enabled = isEnabled(latest);
  return { enabled, startDate: enabled ? latest.effectiveFrom : null };
};

export const planPolicyWrite = (
  policies: readonly OperationPolicy[],
  next: { enabled: boolean; startDate: string },
  today: string,
): PolicyWrite => {
  const [latest] = policies;
  const { enabled } = next;
  const effectiveFrom = enabled ? next.startDate : today;
  const sameDay = policies.find((policy) => policy.effectiveFrom === effectiveFrom);
  const isUpcoming = latest !== undefined && latest.effectiveFrom > today;

  if (!enabled && isUpcoming && sameDay !== undefined)
    return { kind: 'update', policy: latest, enabled, effectiveFrom: latest.effectiveFrom };
  if (sameDay !== undefined) return { kind: 'update', policy: sameDay, enabled, effectiveFrom };
  const startsToday = latest?.effectiveFrom === today && isEnabled(latest);
  if (latest !== undefined && (isUpcoming || startsToday))
    return { kind: 'update', policy: latest, enabled, effectiveFrom };
  return { kind: 'create', enabled, effectiveFrom };
};
