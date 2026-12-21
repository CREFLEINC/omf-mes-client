import { Button, Dialog } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { InfoFacts } from '../../patterns/info-facts';

import './request-cancel-dialog.css';

const t = messages.documentProgress;

export interface WithdrawCancelDialogProps {
  documentNo: string;
  isSaving: boolean;
  banner: ReactNode;
  onClose: () => void;
  onConfirm: () => void;
}

export const WithdrawCancelDialog = ({
  documentNo,
  isSaving,
  banner,
  onClose,
  onConfirm,
}: WithdrawCancelDialogProps) => (
  <Dialog
    open
    onClose={onClose}
    size="sm"
    className="document-cancel-request-dialog"
    closeOnBackdropClick={false}
    showCloseButton={false}
    title={t.withdrawDialog.title}
    footer={
      <>
        <Button variant="outlined" disabled={isSaving} onClick={onClose}>
          {t.withdrawDialog.keepEditing}
        </Button>
        <Button loading={isSaving} disabled={isSaving} onClick={onConfirm}>
          {t.withdrawDialog.confirm}
        </Button>
      </>
    }
  >
    {banner}

    <div className="document-cancel-request-body">
      <InfoFacts rows={[[{ label: t.cancelDialog.targetLabel, value: documentNo, isKey: true }]]} />
      <p>{t.withdrawDialog.lead}</p>
      <p>{t.withdrawDialog.note}</p>
    </div>
  </Dialog>
);
