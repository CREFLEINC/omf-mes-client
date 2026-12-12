import { Button, Dialog, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { InfoFacts } from '../../patterns/info-facts';

import './request-cancel-dialog.css';

const t = messages.documentProgress;

export interface RequestCancelDialogProps {
  documentNo: string;
  documentTypeName: string | null;
  isSaving: boolean;
  banner: ReactNode;
  onClose: () => void;
  onConfirm: () => void;
}

export const RequestCancelDialog = ({
  documentNo,
  documentTypeName,
  isSaving,
  banner,
  onClose,
  onConfirm,
}: RequestCancelDialogProps) => (
  <Dialog
    open
    onClose={onClose}
    size="sm"
    className="document-cancel-request-dialog dialog-icon-cancel"
    closeOnBackdropClick={false}
    showCloseButton={false}
    title={t.cancelDialog.title(documentTypeName)}
    footer={
      <>
        <Button variant="outlined" disabled={isSaving} onClick={onClose}>
          {t.cancelDialog.keepEditing}
        </Button>
        <Button loading={isSaving} disabled={isSaving} onClick={onConfirm}>
          {t.cancelDialog.confirm}
        </Button>
      </>
    }
  >
    {banner}

    <div className="document-cancel-request-body">
      <InfoFacts rows={[[{ label: t.cancelDialog.targetLabel, value: documentNo, isKey: true }]]} />
      <p>{t.cancelDialog.lead}</p>
      <p className="iqc-inspection-action-note" data-tone="warning">
        <Icon name="warning" size={14} aria-hidden />
        {t.cancelDialog.noWithdraw}
      </p>
    </div>
  </Dialog>
);
