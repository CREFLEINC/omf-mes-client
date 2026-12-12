import { Button, Dialog, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { InfoTip } from '../../patterns/info-tip';

const t = messages.approvalInbox;

export interface RejectDialogProps {
  approvalRequestNo: string;
  comment: string;
  isSaving: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export const RejectDialog = ({
  approvalRequestNo,
  comment,
  isSaving,
  onClose,
  onConfirm,
}: RejectDialogProps) => (
  <Dialog
    className="dialog-icon-cancel"
    open
    onClose={onClose}
    size="sm"
    closeOnBackdropClick={false}
    showCloseButton={false}
    title={t.dialog.rejectTitle}
    footer={
      <>
        <Button variant="outlined" disabled={isSaving} onClick={onClose}>
          {messages.common.cancel}
        </Button>
        <Button loading={isSaving} disabled={isSaving} onClick={onConfirm}>
          {t.decision.reject}
        </Button>
      </>
    }
  >
    <div className="users-roles-worker-dialog">
      <div className="users-roles-worker-block">
        <span className="users-roles-worker-block-caption">{t.dialog.rejectCaption}</span>
        <strong>{approvalRequestNo}</strong>
      </div>
      <p>{t.dialog.rejectQuestion}</p>

      <p className="field-label info-label">
        {t.dialog.commentHeading}
        <InfoTip text={t.dialog.commentRecorded} />
      </p>
      <p>{comment}</p>

      <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="warning">
        <Icon name="warning" size={16} aria-hidden />
        {t.dialog.irreversible}
      </p>
    </div>
  </Dialog>
);
