import { Button, Dialog } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

const leave = messages.common.unsavedLeave;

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
    title={leave.title}
    showCloseButton={false}
    footer={
      <>
        <Button variant="outlined" onClick={onClose}>
          {leave.keep}
        </Button>
        <Button onClick={onConfirm}>{leave.confirm}</Button>
      </>
    }
  >
    <p>{leave.body}</p>
  </Dialog>
);
