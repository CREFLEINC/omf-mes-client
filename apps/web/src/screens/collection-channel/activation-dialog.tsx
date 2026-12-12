import { Button, Dialog, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

const t = messages.collectionChannel.activation;

export interface ActivationDialogProps {
  mode: 'deactivate' | 'resume';
  channelKey: string;
  isLoadingTarget: boolean;
  isSaving: boolean;
  banner: ReactNode;
  onClose: () => void;
  onConfirm: () => void;
}

export const ActivationDialog = ({
  mode,
  channelKey,
  isLoadingTarget,
  isSaving,
  banner,
  onClose,
  onConfirm,
}: ActivationDialogProps) => {
  const isDeactivate = mode === 'deactivate';

  return (
    <Dialog
      className={isDeactivate ? 'dialog-icon-block' : 'dialog-icon-restart'}
      open
      onClose={onClose}
      closeOnBackdropClick={false}
      showCloseButton={false}
      size="sm"
      title={isDeactivate ? t.deactivateTitle : t.resumeTitle}
      footer={
        <>
          <Button variant="outlined" onClick={onClose} disabled={isSaving}>
            {messages.common.cancel}
          </Button>
          <Button onClick={onConfirm} loading={isSaving} disabled={isLoadingTarget}>
            {isDeactivate ? t.deactivateAction : t.resumeAction}
          </Button>
        </>
      }
    >
      {banner}

      <div className="users-roles-worker-dialog">
        <div className="users-roles-worker-block">
          <span className="users-roles-worker-block-caption">
            {isDeactivate ? t.deactivateCaption : t.resumeCaption}
          </span>
          <strong>{channelKey}</strong>
        </div>
        <p>{isDeactivate ? t.deactivateQuestion : t.resumeQuestion}</p>
        <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="info">
          <Icon name="info" size={16} aria-hidden />
          {isDeactivate ? t.deactivateImpact : t.resumeImpact}
        </p>
        {isDeactivate && (
          <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="info">
            <Icon name="info" size={16} aria-hidden />
            {t.deactivateReversible}
          </p>
        )}
      </div>
    </Dialog>
  );
};
