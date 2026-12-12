import { Button, Dialog, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

const texts = {
  deactivate: messages.defectCauseCode.deactivate,
  activate: messages.defectCauseCode.activate,
};

export interface DeactivateConfirmDialogProps {
  open: boolean;
  mode?: 'deactivate' | 'activate';
  onClose: () => void;
  onConfirm: () => void;
  isSaving: boolean;
  childCount: number | null;
  banner: ReactNode;
  target?: { code: string; name: string } | undefined;
}

export const DeactivateConfirmDialog = ({
  open,
  mode = 'deactivate',
  onClose,
  onConfirm,
  isSaving,
  childCount,
  banner,
  target,
}: DeactivateConfirmDialogProps) => {
  const t = texts[mode];

  return (
    <Dialog
      className="dialog-icon-block"
      open={open}
      onClose={onClose}
      size="sm"
      title={t.title}
      closeOnBackdropClick={false}
      showCloseButton={false}
      footer={
        <>
          <Button variant="outlined" onClick={onClose}>
            {messages.common.cancel}
          </Button>
          <Button loading={isSaving} disabled={isSaving} onClick={onConfirm}>
            {t.confirm}
          </Button>
        </>
      }
    >
      {banner}
      <div className="users-roles-worker-dialog">
        {target !== undefined && (
          <div className="users-roles-worker-block">
            <span className="users-roles-worker-block-caption">{t.caption}</span>
            <strong>{target.name}</strong>
            <span>{target.code}</span>
          </div>
        )}
        <p>{t.question}</p>
        <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="info">
          <Icon name="info" size={16} aria-hidden />
          {t.description}
        </p>
        {mode === 'deactivate' && childCount !== null && (
          <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="info">
            <Icon name="info" size={16} aria-hidden />
            {texts.deactivate.childCount(childCount)}
          </p>
        )}
      </div>
    </Dialog>
  );
};
