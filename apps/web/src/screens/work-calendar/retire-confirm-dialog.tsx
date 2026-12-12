import { Button, Dialog, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

const t = messages.workCalendar.retire;

export interface RetireConfirmDialogProps {
  target: { name: string; meta: string };
  applicationNote: string;
  isSaving: boolean;
  banner: ReactNode;
  onClose: () => void;
  onConfirm: () => void;
}

export const RetireConfirmDialog = ({
  target,
  applicationNote,
  isSaving,
  banner,
  onClose,
  onConfirm,
}: RetireConfirmDialogProps) => (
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
        <strong>{target.name}</strong>
        <span>{target.meta}</span>
      </div>
      <p>{t.question}</p>
      <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="info">
        <Icon name="info" size={16} aria-hidden />
        {applicationNote}
      </p>
      <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="info">
        <Icon name="info" size={16} aria-hidden />
        {t.impact}
      </p>
      <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="warning">
        <Icon name="warning" size={16} aria-hidden />
        {t.notReversibleHere}
      </p>
    </div>
  </Dialog>
);
