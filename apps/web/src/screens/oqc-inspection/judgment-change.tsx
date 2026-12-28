import { TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId } from 'react';

import { splitJudgmentReason } from '../parts-iqc-inspection/judgment-reason';
import { FieldLabel } from './field-label';
import {
  formatMicro,
  hasQuantityError,
  toMicro,
  toSendableNumber,
  validateQuantities,
  type QuantityDraft,
} from './quantity-draft';

const t = messages.oqcInspection.result.judgmentChange;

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

export const remainingAcceptedOf = (draft: QuantityDraft, inspectedQty: number): string | null => {
  const rejected = draft.rejected.trim() === '' ? 0n : toMicro(draft.rejected);
  const held = draft.held.trim() === '' ? 0n : toMicro(draft.held);
  const total = toMicro(String(inspectedQty));
  if (rejected === null || held === null || total === null) return null;
  const remaining = total - rejected - held;
  return formatMicro(remaining < 0n ? 0n : remaining);
};

export const autoFillJudgmentOf = (
  draft: QuantityDraft,
  acceptanceNumber: number | null,
  inspectedQty: number,
): ExpectedJudgment | null => {
  if (hasQuantityError(validateQuantities(draft))) return null;
  const expected = expectedJudgmentOf(draft, acceptanceNumber);
  if (expected === 'REJECTED' || expected === 'HELD') return expected;
  if (acceptanceNumber === null && toSendableNumber(draft.rejected) > 0) return 'REJECTED';
  return toSendableNumber(draft.accepted) === inspectedQty &&
    toSendableNumber(draft.rejected) === 0 &&
    toSendableNumber(draft.held) === 0
    ? 'ACCEPTED'
    : null;
};

export const needsJudgmentChangeReason = (
  judgment: string,
  expected: ExpectedJudgment | null,
): boolean => expected !== null && judgment !== '' && judgment !== expected;

export const JudgmentReasonNote = ({ remarks }: { remarks: string | null | undefined }) => {
  const { reason } = splitJudgmentReason(remarks);
  return reason === '' ? null : <p className="field-note">{t.recorded(reason)}</p>;
};

export interface JudgmentChangeProps {
  needsReason: boolean;
  reason: string;
  onReasonChange: (reason: string) => void;
  disabled: boolean;
  className?: string;
}

export const JudgmentChange = ({
  needsReason,
  reason,
  onReasonChange,
  disabled,
  className,
}: JudgmentChangeProps) => {
  const reasonId = useId();
  const missing = reason.trim() === '';

  return (
    <>
      {needsReason && (
        <div className={className === undefined ? 'field-cell' : `field-cell ${className}`}>
          <FieldLabel htmlFor={reasonId} label={t.reason} required />
          <TextField
            id={reasonId}
            aria-required="true"
            fullWidth
            containerClassName="oqc-inspection-border-only"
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
