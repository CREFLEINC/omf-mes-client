import { Button } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, type ReactNode } from 'react';

import type { CancelLock } from './cancel-pane';
import { CancelResultPane } from './cancel-result-pane';
import type { CodeNameOf } from './queries';
import type { CancelExecutionView } from './types';

const t = messages.documentProgress;

export interface ExecuteCancelPaneProps {
  hasCancelRequest: boolean;
  isApproved: boolean;
  lock: CancelLock;
  isSaving: boolean;
  isLocked: boolean;
  banner: ReactNode;
  result: CancelExecutionView | null;
  onOpenConfirm: () => void;
  statusName: CodeNameOf;
}

export const ExecuteCancelPane = ({
  hasCancelRequest,
  isApproved,
  lock,
  isSaving,
  isLocked,
  banner,
  result,
  onOpenConfirm,
  statusName,
}: ExecuteCancelPaneProps) => {
  const noteId = useId();

  const blockNote = ((): string | null => {
    if (!hasCancelRequest) return null;
    if (!isApproved) return t.executeCancel.waitingApproval;
    if (lock.kind === 'preparing') return t.executeCancel.preparing;

    return lock.kind === 'failed' ? t.executeCancel.lockFailedNote : null;
  })();

  if (!hasCancelRequest && result === null && banner === null) return null;

  return (
    <section className="detail-section" aria-label={t.executeCancel.label}>
      <div className="detail-section-head">
        <h3>{t.executeCancel.label}</h3>
      </div>

      {banner}

      {result !== null && <CancelResultPane result={result} statusName={statusName} />}

      {hasCancelRequest && (
        <div className="form-actions">
          <div className="field-cell">
            <Button
              disabled={!isApproved || lock.kind !== 'ready' || isLocked}
              loading={isSaving}
              aria-describedby={blockNote === null ? undefined : noteId}
              onClick={onOpenConfirm}
            >
              {t.executeCancel.label}
            </Button>
            {blockNote !== null && (
              <span id={noteId} className="field-note">
                {blockNote}
              </span>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
