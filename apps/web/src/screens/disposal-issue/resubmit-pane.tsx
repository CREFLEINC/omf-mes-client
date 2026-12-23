import { Button, Chip, TextField, type ChipStatus } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId } from 'react';

import type { Submission } from './approval-progress';

const t = messages.disposalIssue;

const APPROVAL_TONE: Readonly<Record<string, ChipStatus>> = {
  PENDING: 'info',
  APPROVED: 'success',
  REJECTED: 'error',
};

const approvalLabelOf = (code: string): string =>
  code === 'APPROVED'
    ? t.resubmit.approved
    : (messages.approvalInbox.requestStatusNames[code] ?? code);

export interface ResubmitPaneProps {
  submission: Submission['kind'];
  approvalStatusCode: string | null;
  reason: string;
  reasonError?: string;
  blockReason: string | null;
  isLocked: boolean;
  onChangeReason: (value: string) => void;
  onOpenConfirm: () => void;
}

export const ResubmitPane = ({
  submission,
  approvalStatusCode,
  reason,
  reasonError,
  blockReason,
  isLocked,
  onChangeReason,
  onOpenConfirm,
}: ResubmitPaneProps) => {
  const reasonId = useId();
  const blockReasonId = `${reasonId}-block`;
  const canSubmit = submission === 'notSubmitted';
  const isSubmitted = submission === 'submitted';
  const isReasonHidden = blockReason === t.actionReasons.needsReason || isSubmitted;

  return (
    <section className="pane" aria-label={t.resubmit.label}>
      <p>{canSubmit ? t.resubmit.lead : t.resubmit.submittedLead}</p>

      {canSubmit && (
        <div className="field-cell">
          <TextField
            fullWidth
            label={t.formFields.submitReason}
            required
            value={reason}
            placeholder={t.form.reasonPlaceholder}
            disabled={isLocked}
            error={reasonError}
            onChange={(event) => {
              onChangeReason(event.target.value);
            }}
          />
        </div>
      )}

      <div className="form-actions">
        <div className="field-cell">
          <Button
            disabled={blockReason !== null || isLocked}
            loading={isLocked}
            aria-describedby={blockReason === null ? undefined : blockReasonId}
            onClick={onOpenConfirm}
          >
            {t.actions.resubmit}
          </Button>
          {isSubmitted && approvalStatusCode !== null ? (
            <span id={blockReasonId} className="field-note">
              <Chip variant="status" status={APPROVAL_TONE[approvalStatusCode] ?? 'idle'} size="sm">
                {approvalLabelOf(approvalStatusCode)}
              </Chip>
            </span>
          ) : (
            blockReason !== null && (
              <span
                id={blockReasonId}
                className={isReasonHidden ? 'visually-hidden' : 'field-note'}
              >
                {blockReason}
              </span>
            )
          )}
        </div>
      </div>
    </section>
  );
};
