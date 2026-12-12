import type { ApiError } from '@omf-mes/api-client';
import { AlertBanner, Button } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { SaveErrorBanner } from '../../patterns/master';
import type { IssueLock } from './issue-lock';
import type { PendingWorkOrder } from './mutations';

export interface IssueActionProps {
  lock: IssueLock;
  releasedNo: string | null;
  pending: PendingWorkOrder | null;
  error: ApiError | null;
}

const REASON_ID = 'emergency-work-order-issue-reason';

const SILENT_REASONS: readonly string[] = [
  messages.emergencyWorkOrder.lock.itemNotChosen,
  messages.emergencyWorkOrder.lock.inputIncomplete,
];

const visibleReason = (reason: string | undefined): string | undefined =>
  reason !== undefined && SILENT_REASONS.includes(reason) ? undefined : reason;

export interface IssueActionButtonsProps {
  lock: IssueLock;
  onIssue: () => void;
  onRetryRelease: () => void;
}

export const IssueActionButtons = ({ lock, onIssue, onRetryRelease }: IssueActionButtonsProps) => {
  const t = messages.emergencyWorkOrder;

  return (
    <div className="emergency-work-order-action-buttons">
      {lock.canRetryRelease && (
        <Button variant="tonal" onClick={onRetryRelease}>
          {t.outcome.retryRelease}
        </Button>
      )}

      <Button
        disabled={lock.reason !== undefined}
        aria-describedby={visibleReason(lock.reason) === undefined ? undefined : REASON_ID}
        onClick={onIssue}
      >
        {t.action}
      </Button>
    </div>
  );
};

export const IssueAction = ({ lock, releasedNo, pending, error }: IssueActionProps) => {
  const t = messages.emergencyWorkOrder;
  const reason = visibleReason(lock.reason);

  return (
    <section
      className="pane emergency-work-order-pane emergency-work-order-action-pane"
      aria-label={t.actionTitle}
    >
      <h2 className="pane-title">{t.actionTitle}</h2>

      <SaveErrorBanner error={error} />

      {releasedNo !== null && (
        <div className="banner-slot">
          <AlertBanner variant="success">{t.outcome.released(releasedNo)}</AlertBanner>
        </div>
      )}

      {pending !== null && (
        <div className="banner-slot">
          <AlertBanner variant="warning">
            {pending.failedAt === 'unknown'
              ? t.outcome.releaseUnknown(pending.workOrderNo)
              : t.outcome.notSent(pending.workOrderNo)}
          </AlertBanner>
        </div>
      )}

      {reason !== undefined && (
        <div className="emergency-work-order-action-row">
          <p id={REASON_ID} role="status">
            {reason}
          </p>
        </div>
      )}
    </section>
  );
};
