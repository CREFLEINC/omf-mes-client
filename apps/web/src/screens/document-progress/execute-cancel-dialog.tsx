import { Button, Dialog, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { InfoFacts } from '../../patterns/info-facts';

const t = messages.documentProgress;

export interface ExecuteCancelDialogProps {
  documentNo: string;
  isSaving: boolean;
  banner: ReactNode;
  onClose: () => void;
  onConfirm: () => void;
}

export const ExecuteCancelDialog = ({
  documentNo,
  isSaving,
  banner,
  onClose,
  onConfirm,
}: ExecuteCancelDialogProps) => (
  <Dialog
    className="dialog-icon-cancel"
    open
    onClose={onClose}
    size="sm"
    closeOnBackdropClick={false}
    showCloseButton={false}
    title={t.executeDialog.title}
    footer={
      <>
        <Button variant="outlined" disabled={isSaving} onClick={onClose}>
          {t.executeDialog.keepEditing}
        </Button>
        <Button loading={isSaving} disabled={isSaving} onClick={onConfirm}>
          {t.executeDialog.confirm}
        </Button>
      </>
    }
  >
    {banner}

    <div className="users-roles-worker-dialog">
      <InfoFacts rows={[[{ label: t.detail.documentNo, value: documentNo, isKey: true }]]} />
      <p>{t.executeDialog.question}</p>
      <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="warning">
        <Icon name="warning" size={16} aria-hidden />
        {t.executeDialog.irreversible}
      </p>
    </div>
  </Dialog>
);
