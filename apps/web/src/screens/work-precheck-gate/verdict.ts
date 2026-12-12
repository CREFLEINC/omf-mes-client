import type { ControlLevelCode, DecisionCode, OverallResultCode } from './codes';

export interface PrecheckTarget {
  inspectionTypeCode: string;
  windowFrom: string;
  latest: {
    inspectionId: number;
    inspectedAt: string;
    overallResultCode: OverallResultCode;
    workerNo?: string | null;
  } | null;
}

export interface VerdictInput {
  controlLevel: ControlLevelCode;
  isEmergency: boolean;
  targets: readonly PrecheckTarget[];
}

export type VerdictReason = 'passed' | 'failed' | 'missing';

export interface Verdict {
  decisionCode: DecisionCode;
  reason: VerdictReason;
  isGateShown: boolean;
  canProceed: boolean;
  canOverride: boolean;
  basisInspectionId: number | null;
}

const latestOf = (targets: readonly PrecheckTarget[]): PrecheckTarget['latest'] =>
  targets.reduce<PrecheckTarget['latest']>((newest, target) => {
    if (target.latest === null) return newest;
    if (newest === null) return target.latest;

    return target.latest.inspectedAt > newest.inspectedAt ? target.latest : newest;
  }, null);

export const decide = ({ controlLevel, isEmergency, targets }: VerdictInput): Verdict => {
  const failures = targets.filter((target) => target.latest?.overallResultCode === 'FAIL');

  if (failures.length > 0) {
    return {
      decisionCode: 'BLOCKED',
      reason: 'failed',
      isGateShown: true,
      canProceed: false,
      canOverride: false,
      basisInspectionId: latestOf(failures)?.inspectionId ?? null,
    };
  }

  const hasMissing = targets.some((target) => target.latest === null);

  if (!hasMissing) {
    return {
      decisionCode: 'PASSED',
      reason: 'passed',
      isGateShown: false,
      canProceed: true,
      canOverride: false,
      basisInspectionId: latestOf(targets)?.inspectionId ?? null,
    };
  }

  if (controlLevel === 'OFF') {
    return {
      decisionCode: 'PASSED',
      reason: 'passed',
      isGateShown: false,
      canProceed: true,
      canOverride: false,
      basisInspectionId: null,
    };
  }

  return {
    decisionCode: controlLevel === 'BLOCK' ? 'BLOCKED' : 'WARNED',
    reason: 'missing',
    isGateShown: true,
    canProceed: controlLevel === 'WARN',
    canOverride: isEmergency,
    basisInspectionId: null,
  };
};
