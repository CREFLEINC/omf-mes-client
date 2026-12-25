import { Button, EmptyState, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, type ReactNode } from 'react';

import { describeCancelBlockReason, type CancelAvailability } from './cancel-availability';
import { readCancelReason } from './cancel-reason-draft';
import { describeLoadError } from './load-error-banner';
import { isCancelResourceForbidden, isCancelResourceNotFound } from './queries';
import { toApiError } from '../../patterns/request';

const t = messages.documentProgress;

export type CancelLock =
  { kind: 'preparing' } | { kind: 'ready' } | { kind: 'failed'; error: unknown };

export interface CancelWithdrawAction {
  isSaving: boolean;
  banner: ReactNode;
  onOpenConfirm: () => void;
}

export interface CancelPaneProps {
  hasCancelResource: boolean;
  isReplaced?: boolean;
  availability: CancelAvailability;
  lock: CancelLock;
  reason: string;
  reasonError?: string;
  isSaving: boolean;
  isLocked: boolean;
  banner: ReactNode;
  withdraw: CancelWithdrawAction | null;
  onChangeReason: (value: string) => void;
  onOpenConfirm: () => void;
  onRetryLock: () => void;
}

interface LockFailureProps {
  error: unknown;
  onRetry: () => void;
}

interface WithdrawActionProps {
  withdraw: CancelWithdrawAction;
  lock: CancelLock;
  isLocked: boolean;
}

const WithdrawAction = ({ withdraw, lock, isLocked }: WithdrawActionProps) => {
  const noteId = useId();

  const note = ((): string | null => {
    if (lock.kind === 'preparing') return t.withdrawCancel.preparing;

    return lock.kind === 'failed' ? t.withdrawCancel.lockFailedNote : null;
  })();

  return (
    <>
      {withdraw.banner}
      <div className="form-actions">
        <div className="field-cell">
          <Button
            variant="outlined"
            disabled={lock.kind !== 'ready' || isLocked}
            loading={withdraw.isSaving}
            aria-describedby={note === null ? undefined : noteId}
            onClick={withdraw.onOpenConfirm}
          >
            {t.withdrawCancel.label}
          </Button>
          {note !== null && (
            <span id={noteId} className="field-note">
              {note}
            </span>
          )}
        </div>
      </div>
    </>
  );
};

const LockFailure = ({ error, onRetry }: LockFailureProps) => {
  const forbidden = isCancelResourceForbidden(error);
  const notFound = isCancelResourceNotFound(error);

  const title = ((): string => {
    if (forbidden) return t.cancelRequest.lockForbiddenTitle;

    return notFound ? t.cancelRequest.lockNotFoundTitle : t.cancelRequest.lockFailedTitle;
  })();

  const description = ((): string => {
    if (forbidden) return t.cancelRequest.lockForbiddenDescription;

    return notFound
      ? t.cancelRequest.lockNotFoundDescription
      : describeLoadError(toApiError(error));
  })();

  return (
    <>
      <EmptyState
        size="sm"
        live
        title={title}
        description={description}
        action={
          forbidden ? undefined : (
            <Button variant="outlined" onClick={onRetry}>
              {messages.common.retry}
            </Button>
          )
        }
      />
    </>
  );
};

export const CancelPane = ({
  hasCancelResource,
  isReplaced = false,
  availability,
  lock,
  reason,
  reasonError,
  isSaving,
  isLocked,
  banner,
  withdraw,
  onChangeReason,
  onOpenConfirm,
  onRetryLock,
}: CancelPaneProps) => {
  const reasonId = useId();
  const blockNoteId = `${reasonId}-block`;

  if (!hasCancelResource) {
    return (
      <section className="detail-section" aria-label={t.cancelRequest.label}>
        <div className="detail-section-head">
          <h3>{t.cancelRequest.label}</h3>
        </div>
        <EmptyState size="sm" title={t.cancelRequest.unsupportedTitle} />
      </section>
    );
  }

  const isBlocked = availability.kind === 'blocked';
  const hasReason = readCancelReason(reason).kind === 'ready';
  const canRequest = !isBlocked && lock.kind === 'ready' && hasReason;

  const blockNote = ((): string | null => {
    if (isBlocked && isReplaced && availability.reasonCode === 'STATE_LOCKED')
      return t.cancelRequest.blocked(t.blockReasons.REPLACED);
    if (isBlocked) return t.cancelRequest.blocked(describeCancelBlockReason(availability));

    return lock.kind === 'preparing' ? t.cancelRequest.preparing : null;
  })();

  if (isBlocked) {
    return (
      <section className="detail-section" aria-label={t.cancelRequest.label}>
        <div className="detail-section-head">
          <h3>{t.cancelRequest.label}</h3>
        </div>
        {banner}
        <p className="field-note">{blockNote}</p>
        {withdraw !== null && (
          <WithdrawAction withdraw={withdraw} lock={lock} isLocked={isLocked} />
        )}
      </section>
    );
  }

  return (
    <section className="detail-section" aria-label={t.cancelRequest.label}>
      <div className="detail-section-head">
        <h3>{t.cancelRequest.label}</h3>
      </div>

      {banner}

      {lock.kind === 'failed' && <LockFailure error={lock.error} onRetry={onRetryLock} />}

      <div className="field-cell">
        <TextField
          fullWidth
          label={t.cancelRequest.reason}
          required
          value={reason}
          placeholder={t.cancelRequest.reasonPlaceholder}
          disabled={isLocked}
          error={reasonError}
          onChange={(event) => {
            onChangeReason(event.target.value);
          }}
        />
      </div>

      <div className="form-actions">
        <div className="field-cell">
          <Button
            disabled={!canRequest || isLocked}
            loading={isSaving}
            aria-describedby={blockNote === null ? undefined : blockNoteId}
            onClick={onOpenConfirm}
          >
            {t.cancelRequest.label}
          </Button>
          {blockNote !== null && (
            <span id={blockNoteId} className="field-note">
              {blockNote}
            </span>
          )}
        </div>
      </div>
    </section>
  );
};
