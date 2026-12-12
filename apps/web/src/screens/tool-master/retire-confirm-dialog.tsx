import { Button, Dialog, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

export interface RetireConfirmDialogProps {
  title: string;
  iconClass: string;
  target: { caption: string; name: string; meta: string };
  question: string;
  impactNote: string;
  reversibilityNote: string;
  referenceNote: string;
  outsideNote: string | null;
  confirmLabel: string;
  isSaving: boolean;
  banner: ReactNode;
  onClose: () => void;
  onConfirm: () => void;
}

export const RetireConfirmDialog = ({
  title,
  iconClass,
  target,
  question,
  impactNote,
  reversibilityNote,
  referenceNote,
  outsideNote,
  confirmLabel,
  isSaving,
  banner,
  onClose,
  onConfirm,
}: RetireConfirmDialogProps) => (
  <Dialog
    className={iconClass}
    open
    onClose={onClose}
    size="sm"
    closeOnBackdropClick={false}
    showCloseButton={false}
    title={title}
    footer={
      <>
        <Button variant="outlined" disabled={isSaving} onClick={onClose}>
          {messages.common.cancel}
        </Button>
        <Button loading={isSaving} disabled={isSaving} onClick={onConfirm}>
          {confirmLabel}
        </Button>
      </>
    }
  >
    {banner}
    <div className="users-roles-worker-dialog">
      <div className="users-roles-worker-block">
        <span className="users-roles-worker-block-caption">{target.caption}</span>
        <strong>{target.name}</strong>
        <span>{target.meta}</span>
      </div>
      <p>{question}</p>
      <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="info">
        <Icon name="info" size={16} aria-hidden />
        {referenceNote}
      </p>
      {outsideNote !== null && (
        <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="info">
          <Icon name="info" size={16} aria-hidden />
          {outsideNote}
        </p>
      )}
      <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="info">
        <Icon name="info" size={16} aria-hidden />
        {impactNote}
      </p>
      <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="warning">
        <Icon name="warning" size={16} aria-hidden />
        {reversibilityNote}
      </p>
    </div>
  </Dialog>
);
