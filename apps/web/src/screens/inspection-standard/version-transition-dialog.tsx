import { Button, Dialog, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

const t = messages.inspectionStandard;

export type VersionTransitionKind = 'confirm' | 'obsolete' | 'reactivate' | 'discard';

const TEXT: Record<
  VersionTransitionKind,
  {
    title: string;
    caption: string;
    question: string;
    action: string;
    description: string;
    tone: 'warning' | 'info';
    icon: string;
  }
> = {
  confirm: {
    title: t.dialog.confirmTitle,
    caption: t.dialog.confirmCaption,
    question: t.dialog.confirmQuestion,
    action: t.actions.confirm,
    description: t.dialog.confirmDescription,
    tone: 'warning',
    icon: 'dialog-icon-check',
  },
  obsolete: {
    title: t.dialog.obsoleteTitle,
    caption: t.dialog.obsoleteCaption,
    question: t.dialog.obsoleteQuestion,
    action: t.actions.obsolete,
    description: t.dialog.obsoleteDescription,
    tone: 'warning',
    icon: 'dialog-icon-block',
  },
  reactivate: {
    title: t.dialog.reactivateVersionTitle,
    caption: t.dialog.reactivateVersionCaption,
    question: t.dialog.reactivateVersionQuestion,
    action: t.actions.reactivate,
    description: t.dialog.reactivateVersionDescription,
    tone: 'info',
    icon: 'dialog-icon-restart',
  },
  discard: {
    title: t.dialog.discardTitle,
    caption: t.dialog.discardCaption,
    question: t.dialog.discardQuestion,
    action: t.actions.discard,
    description: t.dialog.discardDescription,
    tone: 'warning',
    icon: 'dialog-icon-undo',
  },
};

export interface VersionTransitionDialogProps {
  open: boolean;
  kind: VersionTransitionKind;
  onClose: () => void;
  onConfirm: () => void;
  isSaving: boolean;
  banner: ReactNode;
  planVersion: number;
  planLabel?: string;
}

export const VersionTransitionDialog = ({
  open,
  kind,
  onClose,
  onConfirm,
  isSaving,
  banner,
  planVersion,
  planLabel = '',
}: VersionTransitionDialogProps) => {
  const text = TEXT[kind];
  return (
    <Dialog
      className={text.icon}
      open={open}
      onClose={onClose}
      size="sm"
      title={text.title}
      closeOnBackdropClick={false}
      showCloseButton={false}
      footer={
        <>
          <Button variant="outlined" disabled={isSaving} onClick={onClose}>
            {messages.common.cancel}
          </Button>
          <Button loading={isSaving} disabled={isSaving} onClick={onConfirm}>
            {text.action}
          </Button>
        </>
      }
    >
      {banner}
      <div className="users-roles-worker-dialog">
        {planVersion > 0 && (
          <div className="users-roles-worker-block">
            <span className="users-roles-worker-block-caption">{text.caption}</span>
            <strong>{t.values.version(planVersion)}</strong>
            <span>{planLabel}</span>
          </div>
        )}
        <p>{text.question}</p>
        <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone={text.tone}>
          <Icon name={text.tone} size={16} aria-hidden />
          {text.description}
        </p>
      </div>
    </Dialog>
  );
};
