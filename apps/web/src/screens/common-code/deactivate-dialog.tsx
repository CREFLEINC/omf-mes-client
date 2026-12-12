import { Button, Dialog, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

const t = messages.commonCode.dialog;

export interface DeactivateDialogProps {
  open: boolean;
  title: string;
  question: string;
  description: string;
  onClose: () => void;
  onConfirm: () => void;
  isSaving: boolean;
  confirmDisabled?: boolean;
  banner: ReactNode;
}

export const DeactivateDialog = ({
  open,
  title,
  question,
  description,
  onClose,
  onConfirm,
  isSaving,
  confirmDisabled = false,
  banner,
}: DeactivateDialogProps) => (
  <Dialog
    open={open}
    onClose={onClose}
    size="sm"
    title={title}
    className="dialog-icon-block"
    closeOnBackdropClick={false}
    showCloseButton={false}
    footer={
      <>
        <Button
          variant="outlined"
          className="app-button-neutral"
          disabled={isSaving}
          onClick={onClose}
        >
          {messages.common.cancel}
        </Button>
        <Button loading={isSaving} disabled={isSaving || confirmDisabled} onClick={onConfirm}>
          {messages.common.deactivate}
        </Button>
      </>
    }
  >
    {banner}
    <div className="users-roles-worker-dialog">
      <p>{question}</p>
      <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="info">
        <Icon name="info" size={16} aria-hidden />
        {description}
      </p>
      <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="warning">
        <Icon name="warning" size={16} aria-hidden />
        {t.deactivateWarning}
      </p>
    </div>
  </Dialog>
);
