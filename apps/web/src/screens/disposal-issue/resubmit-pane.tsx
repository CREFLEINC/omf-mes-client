import { Button, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId } from 'react';

import type { Submission } from './approval-progress';
import { DoneMessage } from './done-message';

const t = messages.disposalIssue;

export interface ResubmitPaneProps {
  submission: Submission['kind'];
  isApproved: boolean;
  isRejected: boolean;
  reason: string;
  reasonError?: string;
  blockReason: string | null;
  isLocked: boolean;
  onChangeReason: (value: string) => void;
  onOpenConfirm: () => void;
}

export const ResubmitPane = ({
  submission,
  isApproved,
  isRejected,
  reason,
  reasonError,
  blockReason,
  isLocked,
  onChangeReason,
  onOpenConfirm,
}: ResubmitPaneProps) => {
  const reasonId = useId();
  const blockReasonId = `${reasonId}-block`;
  const canSubmit = submission === 'notSubmitted' || isRejected;
  const openLead = isRejected ? t.resubmit.rejectedLead : t.resubmit.lead;

  if (isApproved) {
    return (
      <section className="pane disposal-issue-done" aria-label={t.resubmit.approvedTitle}>
        <div className="disposal-issue-done-head">
          <h3 className="pane-title">{t.resubmit.approvedTitle}</h3>
          <DoneMessage text={t.resubmit.approved} />
        </div>
      </section>
    );
  }

  return (
    <section className="pane" aria-label={t.resubmit.label}>
      <p>{canSubmit ? openLead : t.resubmit.submittedLead}</p>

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
          {blockReason !== null && (
            <span
              id={blockReasonId}
              className={
                blockReason === t.actionReasons.needsReason ? 'visually-hidden' : 'field-note'
              }
            >
              {blockReason}
            </span>
          )}
        </div>
      </div>
    </section>
  );
};
