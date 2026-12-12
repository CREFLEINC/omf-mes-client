import { Button, Dialog, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { approvalTypeLabelOf } from './code-options';

const t = messages.approvalRoute;

export type ActivationIntent = 'deactivate' | 'activate';

export interface ActivationDialogProps {
  intent: ActivationIntent;
  approvalTypeCode: string;
  inProgressCount: number;
  stepCount: number;
  isSaving: boolean;
  banner: ReactNode;
  onClose: () => void;
  onConfirm: () => void;
}

export const ActivationDialog = ({
  intent,
  approvalTypeCode,
  inProgressCount,
  stepCount,
  isSaving,
  banner,
  onClose,
  onConfirm,
}: ActivationDialogProps) => {
  const isDeactivate = intent === 'deactivate';

  return (
    <Dialog
      className={isDeactivate ? 'dialog-icon-block' : 'dialog-icon-restart'}
      open
      onClose={onClose}
      size="sm"
      closeOnBackdropClick={false}
      showCloseButton={false}
      title={isDeactivate ? t.dialog.deactivateTitle : t.dialog.activateTitle}
      footer={
        <>
          <Button variant="outlined" disabled={isSaving} onClick={onClose}>
            {messages.common.cancel}
          </Button>
          <Button loading={isSaving} disabled={isSaving} onClick={onConfirm}>
            {isDeactivate ? messages.common.deactivate : t.actions.activate}
          </Button>
        </>
      }
    >
      {banner}

      <div className="users-roles-worker-dialog">
        <div className="users-roles-worker-block">
          <span className="users-roles-worker-block-caption">
            {isDeactivate ? t.dialog.deactivateCaption : t.dialog.activateCaption}
          </span>
          <strong>{approvalTypeLabelOf(approvalTypeCode)}</strong>
          <span>{t.dialog.targetMeta(stepCount)}</span>
        </div>
        <p>{isDeactivate ? t.dialog.deactivateQuestion : t.dialog.activateQuestion}</p>
        {isDeactivate ? (
          <>
            <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="warning">
              <Icon name="warning" size={16} aria-hidden />
              {t.dialog.deactivateBlocks(approvalTypeLabelOf(approvalTypeCode))}
            </p>
            <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="info">
              <Icon name="info" size={16} aria-hidden />
              <span>
                <span>
                  {inProgressCount === 0
                    ? t.dialog.deactivateInProgressNone
                    : t.dialog.deactivateInProgress(inProgressCount)}
                </span>{' '}
                <span>{t.dialog.deactivateReversible}</span>
              </span>
            </p>
          </>
        ) : (
          <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="info">
            <Icon name="info" size={16} aria-hidden />
            {t.dialog.activateOpens(approvalTypeLabelOf(approvalTypeCode))}
          </p>
        )}
      </div>
    </Dialog>
  );
};
