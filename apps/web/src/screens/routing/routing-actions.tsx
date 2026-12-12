import { Button } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { DisabledAction } from './disabled-action';
import type { RoutingStatusView } from './routing-status';

const t = messages.routing;

export interface RoutingActionsProps {
  mode: 'create' | 'edit';
  routingVersion: number | null;
  status: RoutingStatusView | null;
  isDirty: boolean;
  isSaving: boolean;
  saveBlockedReason?: string | null;
  onSave: () => void;
  onCancel: () => void;
  confirmDisabledReason: string | null;
  obsoleteDisabledReason: string | null;
  isTransitioning: boolean;
  onConfirm: () => void;
  onObsolete: () => void;
  onCompare?: () => void;
  onHistory?: () => void;
}

export const RoutingActions = ({
  mode,
  routingVersion,
  status,
  isDirty,
  isSaving,
  saveBlockedReason = null,
  onSave,
  onCancel,
  confirmDisabledReason,
  obsoleteDisabledReason,
  isTransitioning,
  onConfirm,
  onObsolete,
  onCompare,
  onHistory,
}: RoutingActionsProps) => {
  const isLockedByState = status !== null && !status.isEditable;
  const showObsolete = status !== null && status.status !== 'draft';
  const hasEarlierRevision = routingVersion !== null && routingVersion > 1;
  const saveLabel = mode === 'create' ? t.actions.createRouting : messages.common.save;

  const canSubmit = mode === 'create' || isDirty;

  return (
    <div className="form-actions">
      {hasEarlierRevision && (
        <>
          {onCompare === undefined ? (
            <DisabledAction
              label={t.actions.compareRevisions}
              reason={t.actionReasons.compareRevisionsUnavailable}
            />
          ) : (
            <div className="field-cell">
              <Button variant="outlined" onClick={onCompare}>
                {t.actions.compareRevisions}
              </Button>
            </div>
          )}
          {onHistory === undefined ? (
            <DisabledAction
              label={t.actions.changeHistory}
              reason={t.actionReasons.changeHistoryUnavailable}
              className="form-actions-secondary"
            />
          ) : (
            <div className="field-cell form-actions-secondary">
              <Button variant="outlined" onClick={onHistory}>
                {t.actions.changeHistory}
              </Button>
            </div>
          )}
        </>
      )}

      {!isLockedByState && (
        <>
          <Button variant="outlined" disabled={!canSubmit} onClick={onCancel}>
            {messages.common.cancel}
          </Button>

          {saveBlockedReason !== null && isDirty ? (
            <DisabledAction label={saveLabel} reason={saveBlockedReason} quiet />
          ) : (
            <Button disabled={!canSubmit || isSaving} loading={isSaving} onClick={onSave}>
              {saveLabel}
            </Button>
          )}

          {mode === 'edit' &&
            (confirmDisabledReason === null ? (
              <div className="field-cell">
                <Button variant="outlined" disabled={isTransitioning} onClick={onConfirm}>
                  {t.actions.confirm}
                </Button>
              </div>
            ) : (
              <DisabledAction label={t.actions.confirm} reason={confirmDisabledReason} quiet />
            ))}
        </>
      )}

      {showObsolete && obsoleteDisabledReason === null && (
        <div className="field-cell routing-obsolete-action">
          <Button variant="outlined" disabled={isTransitioning} onClick={onObsolete}>
            {t.actions.obsolete}
          </Button>
        </div>
      )}
    </div>
  );
};
