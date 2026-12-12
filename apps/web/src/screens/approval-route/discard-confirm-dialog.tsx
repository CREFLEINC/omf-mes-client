import { Button, Dialog } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

const t = messages.approvalRoute;

export interface DiscardConfirmDialogProps {
  onConfirm: () => void;
  onClose: () => void;
}

export const DiscardConfirmDialog = ({ onConfirm, onClose }: DiscardConfirmDialogProps) => (
  <Dialog
    className="dialog-icon-undo"
    open
    onClose={onClose}
    size="sm"
    title={t.dialog.discardTitle}
    showCloseButton={false}
    footer={
      <>
        <Button variant="outlined" onClick={onClose}>
          {t.actions.keepEditing}
        </Button>
        <Button onClick={onConfirm}>{t.actions.discardDraft}</Button>
      </>
    }
  >
    <p>{t.dialog.discardBody}</p>
  </Dialog>
);
