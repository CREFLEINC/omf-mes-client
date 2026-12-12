import { TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId } from 'react';

import { FieldLabel } from './field-label';
import {
  fromServerQty,
  hasQuantityError,
  toMicro,
  toSendableNumber,
  toTotals,
  validateQuantities,
  type QuantityDraft,
} from './quantity-draft';
import type { SamplingRule } from './sample-qty';

const t = messages.iqcInspection.result.judgmentChange;

export interface PlanVersionRule extends SamplingRule {
  acceptanceNumber: number | null;
  inspectionPlanId: number;
  planVersion: number;
}

export type ExpectedJudgment = 'ACCEPTED' | 'REJECTED' | 'HELD';

export const JUDGMENT_CHANGE_REASON_MAX = 500;

export const expectedJudgmentOf = (
  draft: QuantityDraft,
  acceptanceNumber: number | null,
): ExpectedJudgment | null => {
  if (acceptanceNumber === null || hasQuantityError(validateQuantities(draft))) return null;
  if (toSendableNumber(draft.rejected) > acceptanceNumber) return 'REJECTED';
  if (toSendableNumber(draft.held) > 0) return 'HELD';
  return 'ACCEPTED';
};

export const autoJudgmentOf = (
  draft: QuantityDraft,
  acceptanceNumber: number | null,
  inspectedQty: number,
): ExpectedJudgment | null => {
  if (acceptanceNumber !== null) return expectedJudgmentOf(draft, acceptanceNumber);
  if (hasQuantityError(validateQuantities(draft))) return null;
  if ((toMicro(draft.rejected) ?? 0n) > 0n) return 'REJECTED';
  return isAllAccepted(draft, inspectedQty) ? 'ACCEPTED' : null;
};

export const isAllAccepted = (draft: QuantityDraft, inspectedQty: number): boolean => {
  const totals = toTotals(draft, inspectedQty);
  return (
    totals.kind === 'counted' &&
    totals.matches &&
    toMicro(draft.accepted) === fromServerQty(inspectedQty)
  );
};

export const needsJudgmentChangeReason = (
  judgment: string,
  expected: ExpectedJudgment | null,
): boolean => expected !== null && judgment !== '' && judgment !== expected;

export interface JudgmentChangeProps {
  needsReason: boolean;
  reason: string;
  onReasonChange: (reason: string) => void;
  disabled: boolean;
}

export const JudgmentChange = ({
  needsReason,
  reason,
  onReasonChange,
  disabled,
}: JudgmentChangeProps) => {
  const reasonId = useId();
  const missing = reason.trim() === '';

  return (
    <>
      {needsReason && (
        <div className="field-cell">
          <FieldLabel htmlFor={reasonId} label={t.reason} required />
          <TextField
            id={reasonId}
            fullWidth
            containerClassName="iqc-inspection-border-only"
            placeholder={t.reasonPlaceholder}
            value={reason}
            maxLength={JUDGMENT_CHANGE_REASON_MAX}
            disabled={disabled}
            error={missing ? t.reasonMissing : undefined}
            onChange={(event) => {
              onReasonChange(event.target.value);
            }}
          />
        </div>
      )}
    </>
  );
};
