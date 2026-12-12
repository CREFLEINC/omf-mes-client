import { Button, Dialog, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

const t = messages.productDisposalRequest.confirm;

export interface SubmitConfirmDialogProps {
  count: number;
  qtyText: string;
  onConfirm: () => void;
  onClose: () => void;
}

export const SubmitConfirmDialog = ({
  count,
  qtyText,
  onConfirm,
  onClose,
}: SubmitConfirmDialogProps) => (
  <Dialog
    className="dialog-icon-send"
    open
    onClose={onClose}
    size="sm"
    closeOnBackdropClick={false}
    showCloseButton={false}
    title={t.title}
    footer={
      <>
        <Button variant="outlined" onClick={onClose}>
          {t.cancel}
        </Button>
        <Button onClick={onConfirm}>{t.submit}</Button>
      </>
    }
  >
    <div className="users-roles-worker-dialog">
      <p>{t.question(count, qtyText)}</p>
      <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="info">
        <Icon name="info" size={16} aria-hidden />
        {t.approvalNote}
      </p>
      <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="warning">
        <Icon name="warning" size={16} aria-hidden />
        {t.irreversible}
      </p>
    </div>
  </Dialog>
);
