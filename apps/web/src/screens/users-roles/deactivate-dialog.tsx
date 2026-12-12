import { Button, Dialog, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

export interface DeactivateDialogProps {
  open: boolean;
  title: string;
  description: string;
  onClose: () => void;
  onConfirm: () => void;
  isSaving: boolean;
  banner: ReactNode;
  showCloseButton?: boolean;
  target?: { caption: string; name: string; meta: string };
  warning?: string;
  noteTone?: 'warning' | 'info';
  confirmLabel?: string;
  iconClassName?: string;
}

export const DeactivateDialog = ({
  open,
  title,
  description,
  onClose,
  onConfirm,
  isSaving,
  banner,
  showCloseButton = true,
  target,
  warning,
  noteTone = 'warning',
  confirmLabel = messages.common.deactivate,
  iconClassName = 'dialog-icon-block',
}: DeactivateDialogProps) => (
  <Dialog
    className={iconClassName}
    open={open}
    onClose={onClose}
    size="md"
    title={title}
    closeOnBackdropClick={false}
    showCloseButton={showCloseButton}
    footer={
      <>
        <Button variant="outlined" onClick={onClose}>
          {messages.common.cancel}
        </Button>
        <Button loading={isSaving} disabled={isSaving} onClick={onConfirm}>
          {confirmLabel}
        </Button>
      </>
    }
  >
    {banner}
    <div className="users-roles-worker-dialog">
      {target !== undefined && (
        <div className="users-roles-worker-block">
          <span className="users-roles-worker-block-caption">{target.caption}</span>
          <strong>{target.name}</strong>
          <span>{target.meta}</span>
        </div>
      )}
      <p>{description}</p>
      {warning !== undefined && (
        <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone={noteTone}>
          <Icon name={noteTone} size={16} aria-hidden />
          {warning}
        </p>
      )}
    </div>
  </Dialog>
);
