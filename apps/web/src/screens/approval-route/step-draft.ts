import { messages } from '@omf-mes/i18n';

import type { ApproverOption } from './approver-options';
import type { ApprovalRouteStep, ApprovalRouteStepInput, ApprovalRouteStepsReplace } from './types';

const t = messages.approvalRoute;

export interface StepDraft {
  draftId: string;
  approverUserId: number | null;
  approverName: string | null;
  approverDepartmentName: string | null;
  approverIsActive: boolean;
}

const toDisplayName = (value: string | undefined): string | null =>
  value === undefined || value === '' ? null : value;

export const toStepDrafts = (steps: readonly ApprovalRouteStep[]): StepDraft[] =>
  steps.map((step) => ({
    draftId: `saved:${String(step.approvalRouteStepId)}`,
    approverUserId: step.approverUserId ?? null,
    approverName: toDisplayName(step.approverName),
    approverDepartmentName: toDisplayName(step.approverDepartmentName),
    approverIsActive: step.approverIsActive,
  }));

let newDraftSequence = 0;

export const createStepDraft = (approver: ApproverOption | null): StepDraft | null => {
  if (approver === null) return null;

  newDraftSequence += 1;

  return {
    draftId: `new:${String(newDraftSequence)}`,
    approverUserId: approver.appUserId,
    approverName: approver.approverName,
    approverDepartmentName: null,
    approverIsActive: approver.isActive,
  };
};

export const moveStepDraft = (
  drafts: readonly StepDraft[],
  from: number,
  to: number,
): StepDraft[] => {
  const isOutOfRange =
    from < 0 || from >= drafts.length || to < 0 || to >= drafts.length || from === to;

  if (isOutOfRange) return [...drafts];

  const next = [...drafts];
  const [moved] = next.splice(from, 1);

  if (moved === undefined) return [...drafts];

  next.splice(to, 0, moved);

  return next;
};

export const removeStepDraft = (drafts: readonly StepDraft[], draftId: string): StepDraft[] =>
  drafts.filter((draft) => draft.draftId !== draftId);

export const stepRemoveBlockedReason = (draftCount: number): string | null =>
  draftCount <= 1 ? t.actionReasons.stepRemoveLast : null;

export const duplicateApproverIds = (drafts: readonly StepDraft[]): ReadonlySet<number> => {
  const seen = new Set<number>();
  const duplicated = new Set<number>();

  for (const draft of drafts) {
    if (draft.approverUserId === null) continue;

    if (seen.has(draft.approverUserId)) duplicated.add(draft.approverUserId);

    seen.add(draft.approverUserId);
  }

  return duplicated;
};

export const toStepsReplaceBody = (
  drafts: readonly StepDraft[],
): ApprovalRouteStepsReplace | null => {
  if (drafts.length === 0) return null;

  const steps: ApprovalRouteStepInput[] = [];

  for (const draft of drafts) {
    if (draft.approverUserId === null) return null;

    steps.push({ approverTypeCode: 'USER' as const, approverUserId: draft.approverUserId });
  }

  return { steps };
};

const isSameDraft = (a: StepDraft, b: StepDraft | undefined): boolean =>
  b !== undefined && a.draftId === b.draftId && a.approverUserId === b.approverUserId;

export const isSameStepDrafts = (a: readonly StepDraft[], b: readonly StepDraft[]): boolean =>
  a.length === b.length && a.every((draft, index) => isSameDraft(draft, b[index]));

export interface StepSaveGate {
  drafts: readonly StepDraft[];
  baseline: readonly StepDraft[];
  isRouteFormDirty: boolean;
}

export const stepSaveBlockedReason = (gate: StepSaveGate): string | null => {
  if (gate.isRouteFormDirty) return t.actionReasons.stepSaveFormDirty;
  if (gate.drafts.length === 0) return t.actionReasons.stepSaveNoSteps;
  if (gate.drafts.some((draft) => draft.approverUserId === null)) {
    return t.actionReasons.stepSaveApproverMissing;
  }

  return isSameStepDrafts(gate.drafts, gate.baseline) ? t.actionReasons.stepSaveNoChanges : null;
};

export const stepAddBlockedReason = (approver: ApproverOption | null): string | null =>
  approver === null ? t.actionReasons.stepAddNoApprover : null;
