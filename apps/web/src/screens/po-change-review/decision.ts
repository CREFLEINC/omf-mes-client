import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import type { AffectedWorkOrder, ChangeNotification } from './types';

export type AcknowledgeBody = components['schemas']['ProductionOrderAcknowledge'];
export type WorkOrderAdjustment = components['schemas']['WorkOrderAdjustment'];

export type DecisionCode = AcknowledgeBody['decisionCode'];

export const REASON_MAX = 500;

export interface DecisionDraft {
  decision: DecisionCode | null;
  reason: string;
  adjustments: Readonly<Record<string, string>>;
}

export const EMPTY_DECISION: DecisionDraft = { decision: null, reason: '', adjustments: {} };

export const reasonError = (draft: DecisionDraft): string | undefined => {
  const t = messages.poChangeReview.decision;
  if (draft.decision !== 'PROCEED') return undefined;

  const value = draft.reason.trim();
  if (value === '') return t.reasonRequired;
  if (value.length > REASON_MAX) return t.reasonTooLong;

  return undefined;
};

export const adjustmentError = (text: string): string | undefined => {
  const t = messages.poChangeReview.workOrders;
  const trimmed = text.trim();
  if (trimmed === '') return undefined;
  const value = Number(trimmed.replace(/,/g, ''));
  if (Number.isNaN(value)) return t.adjustNotNumber;
  if (value < 0) return t.adjustNegative;

  return undefined;
};

export const adjustmentErrors = (
  draft: DecisionDraft,
  workOrders: readonly AffectedWorkOrder[],
): Record<string, string> => {
  if (draft.decision !== 'APPLY') return {};
  const errors: Record<string, string> = {};
  for (const workOrder of workOrders) {
    const error = adjustmentError(draft.adjustments[String(workOrder.workOrderId)] ?? '');
    if (error !== undefined) errors[String(workOrder.workOrderId)] = error;
  }

  return errors;
};

export const toAdjustments = (
  draft: DecisionDraft,
  workOrders: readonly AffectedWorkOrder[],
): WorkOrderAdjustment[] =>
  workOrders.flatMap((workOrder) => {
    const text = (draft.adjustments[String(workOrder.workOrderId)] ?? '').trim();
    if (text === '' || workOrder.versionNo === null || adjustmentError(text) !== undefined) {
      return [];
    }

    return [
      {
        workOrderId: workOrder.workOrderId,
        versionNo: workOrder.versionNo,
        orderQty: Number(text.replace(/,/g, '')),
      },
    ];
  });

export interface DecisionGateInput {
  selected: ChangeNotification | null;
  draft: DecisionDraft;
  workOrders: readonly AffectedWorkOrder[];
  isSaving: boolean;
}

export const decisionLockReason = (input: DecisionGateInput): string | undefined => {
  const t = messages.poChangeReview.lock;

  if (input.isSaving) return t.saving;
  if (input.selected === null) return t.selectNone;
  if (input.selected.lastChange === null) return t.noChange;
  if (input.draft.decision === null) return t.decisionNone;
  if (reasonError(input.draft) !== undefined) return t.reason;
  if (Object.keys(adjustmentErrors(input.draft, input.workOrders)).length > 0) return t.adjustment;

  return undefined;
};

export const toAcknowledgeBody = (input: DecisionGateInput): AcknowledgeBody | null => {
  if (decisionLockReason(input) !== undefined) return null;
  if (input.draft.decision === null) return null;

  if (input.draft.decision === 'PROCEED') {
    return { decisionCode: 'PROCEED', reason: input.draft.reason.trim() };
  }

  const workOrderAdjustments = toAdjustments(input.draft, input.workOrders);

  return {
    decisionCode: 'APPLY',
    ...(workOrderAdjustments.length === 0 ? {} : { workOrderAdjustments }),
  };
};

export interface DecisionWarnings {
  mismatch: boolean;
  applyWithoutAdjustment: boolean;
  overProduced: AffectedWorkOrder[];
}

export const decisionWarnings = (
  draft: DecisionDraft,
  workOrders: readonly AffectedWorkOrder[],
  changedQty: number | null,
): DecisionWarnings => {
  const adjustments = toAdjustments(draft, workOrders);
  const adjustedQtyOf = new Map(adjustments.map((one) => [one.workOrderId, one.orderQty]));

  return {
    mismatch: draft.decision === 'PROCEED',
    applyWithoutAdjustment:
      draft.decision === 'APPLY' && workOrders.length > 0 && adjustments.length === 0,
    overProduced: workOrders.filter((one) => {
      if (one.producedQty === null) return false;
      const target = adjustedQtyOf.get(one.workOrderId);
      if (target !== undefined) return one.producedQty > target;
      return adjustments.length === 0 && changedQty !== null && one.producedQty > changedQty;
    }),
  };
};
