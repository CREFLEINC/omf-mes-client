import { Button, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, type ReactNode } from 'react';

import { InfoTip } from '../../patterns/info-tip';

import { decisionBlockedReason } from './decision-draft';
import { DisabledAction } from './disabled-action';

const t = messages.approvalInbox;

export interface DecisionPaneProps {
  isMyTurn: boolean;
  comment: string;
  onChangeComment: (value: string) => void;
  commentError?: string;
  isLocked: boolean;
  onApprove: () => void;
  onReject: () => void;
  banner: ReactNode;
}

export const DecisionPane = ({
  isMyTurn,
  comment,
  onChangeComment,
  commentError,
  isLocked,
  onApprove,
  onReject,
  banner,
}: DecisionPaneProps) => {
  const commentId = useId();
  const state = { isMyTurn, comment };
  const approveBlocked = decisionBlockedReason('approve', state);
  const rejectBlocked = decisionBlockedReason('reject', state);
  const isNotMyTurn = !isMyTurn;
  const isCommentDisabled = isNotMyTurn || isLocked;
  const turnNoteId = useId();

  return (
    <div className="detail-section" role="group" aria-label={t.panes.decision}>
      <div className="detail-section-head">
        <h3>
          {t.panes.decision}
          <InfoTip text={t.decision.lockNote} />
        </h3>
      </div>
      {banner}

      <div className="approval-inbox-decision-row">
        <div className="field-cell">
          <label className="field-label" htmlFor={commentId}>
            {t.decision.commentLabel}
          </label>
          <TextField
            id={commentId}
            fullWidth
            value={comment}
            disabled={isCommentDisabled}
            aria-describedby={isNotMyTurn ? turnNoteId : undefined}
            disabledReason={isLocked ? t.decision.commentSendingReason : undefined}
            error={commentError}
            onChange={(event) => {
              onChangeComment(event.target.value);
            }}
          />
        </div>

        <div className="form-actions approval-inbox-actions">
          {isNotMyTurn ? (
            <>
              <Button variant="outlined" disabled aria-describedby={turnNoteId}>
                {t.decision.reject}
              </Button>
              <Button variant="filled" disabled aria-describedby={turnNoteId}>
                {t.decision.approve}
              </Button>
              <InfoTip text={t.decision.blockedNotMyTurn(t.decision.approve)} />
            </>
          ) : (
            <>
              {rejectBlocked === null ? (
                <Button variant="outlined" disabled={isLocked} onClick={onReject}>
                  {t.decision.reject}
                </Button>
              ) : (
                <DisabledAction label={t.decision.reject} reason={rejectBlocked} />
              )}

              {approveBlocked === null ? (
                <Button variant="filled" disabled={isLocked} onClick={onApprove}>
                  {t.decision.approve}
                </Button>
              ) : (
                <DisabledAction
                  variant="filled"
                  label={t.decision.approve}
                  reason={approveBlocked}
                />
              )}
            </>
          )}
        </div>
      </div>
      {isNotMyTurn && (
        <p id={turnNoteId} className="visually-hidden">
          {t.decision.blockedNotMyTurn(t.decision.approve)}
        </p>
      )}
    </div>
  );
};
