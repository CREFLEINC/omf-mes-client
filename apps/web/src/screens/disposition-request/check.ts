import type { ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import type { DecisionRow, TargetRow } from './types';

export type CheckTone = 'idle' | 'error' | 'warning' | 'ready' | 'pending' | 'done';

export interface Check {
  tone: CheckTone;
  text: string;
  items: string[];
  canSubmit: boolean;
  isUncertain: boolean;
}

export const isUncertainOutcome = (error: ApiError | null): boolean =>
  error !== null && (error.kind === 'network' || (error.kind === 'http' && error.status >= 500));

export interface CheckInput {
  row: TargetRow;
  detail: { isPending: boolean; isError: boolean };
  severityReady: boolean;
  severityName: string | null;
  hasDescription: boolean;
  isDescriptionShort: boolean;
  isQtyEmpty: boolean;
  qtyError: string | undefined;
  qtyText: string;
  uomLabel: string;
  decisionTotals: readonly string[];
  isSaving: boolean;
  writeError: ApiError | null;
}

const line = (tone: CheckTone, text: string, items: string[] = []): Check => ({
  tone,
  text,
  items,
  canSubmit: false,
  isUncertain: false,
});

export const toCheck = (input: CheckInput): Check => {
  const t = messages.dispositionRequest.check;
  const { row } = input;

  if (isUncertainOutcome(input.writeError)) {
    return { ...line('error', t.uncertain), isUncertain: true };
  }
  if (input.isSaving) return line('idle', t.saving);

  if (row.stage === 'PENDING_DECISION') return line('pending', t.pending, [t.pendingWhere]);
  if (row.stage === 'DECIDED') return line('done', t.decided, [...input.decisionTotals]);
  if (row.stage === null) return line('error', t.unknownStage(row.stageCodeText));

  const isNew = row.nonconformanceId === null;
  if (isNew) {
    if (row.lotId === null) return line('idle', t.noLot);
    if (!input.severityReady) return line('error', t.severityPending);
    if (input.severityName === null) return line('idle', t.noSeverity);
    if (!input.hasDescription) return line('idle', t.noDescription);
  } else {
    if (input.detail.isError) return line('error', t.detailFailed);
    if (input.detail.isPending) return line('idle', t.detailLoading);
  }
  if (input.isQtyEmpty) return line('idle', t.noQty);
  if (input.qtyError !== undefined) return line('error', t.qtyError, [input.qtyError]);

  const short = isNew && input.isDescriptionShort;
  return {
    tone: short ? 'warning' : 'ready',
    text: t.ready(input.qtyText, input.uomLabel),
    items: [
      ...(isNew && input.severityName !== null ? [t.severity(input.severityName)] : []),
      ...(short ? [t.shortDescription] : []),
      t.handoff,
    ],
    canSubmit: true,
    isUncertain: false,
  };
};

export const toDecisionTotals = (
  decisions: readonly DecisionRow[],
  typeLabel: (code: string) => string,
  uomLabel: (uomId: number) => string,
  formatQty: (value: number) => string,
): string[] => {
  const t = messages.dispositionRequest.check;
  const totals = new Map<string, { typeCode: string; uomId: number; qty: number }>();
  for (const decision of decisions) {
    const key = `${decision.dispositionTypeCode}:${String(decision.uomId)}`;
    const found = totals.get(key);
    if (found === undefined) {
      totals.set(key, {
        typeCode: decision.dispositionTypeCode,
        uomId: decision.uomId,
        qty: decision.decisionQty,
      });
    } else {
      found.qty += decision.decisionQty;
    }
  }

  return [...totals.values()].map((total) =>
    t.decisionQty(typeLabel(total.typeCode), formatQty(total.qty), uomLabel(total.uomId)),
  );
};

export const hasNormalDecision = (decisions: readonly DecisionRow[]): boolean =>
  decisions.some((decision) => decision.dispositionTypeCode === 'NORMAL');
