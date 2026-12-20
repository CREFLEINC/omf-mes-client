import { Button, Dialog, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import type { XrfMaterial } from './material-form';

const t = messages.xrfMaterial.deactivate;

export interface DeactivateDialogProps {
  material: XrfMaterial;
  isSaving: boolean;
  banner: ReactNode;
  onClose: () => void;
  onConfirm: () => void;
}

export const DeactivateDialog = ({
  material,
  isSaving,
  banner,
  onClose,
  onConfirm,
}: DeactivateDialogProps) => (
  <Dialog
    className="dialog-icon-block"
    open
    onClose={onClose}
    size="sm"
    closeOnBackdropClick={false}
    showCloseButton={false}
    title={t.title}
    footer={
      <>
        <Button variant="outlined" disabled={isSaving} onClick={onClose}>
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
      <div className="users-roles-worker-block">
        <span className="users-roles-worker-block-caption">{t.caption}</span>
        <strong>{material.materialName}</strong>
        <span>{material.materialCode}</span>
      </div>
      <p>{t.question}</p>
      <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="info">
        <Icon name="info" size={16} aria-hidden />
        {t.impact}
      </p>
      <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="info">
        <Icon name="info" size={16} aria-hidden />
        {t.reversible}
      </p>
    </div>
  </Dialog>
);
