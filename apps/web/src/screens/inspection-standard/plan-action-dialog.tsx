import { Button, Dialog, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

const t = messages.inspectionStandard;

export type PlanActionKind = 'deactivate' | 'activate';

const TEXT: Record<
  PlanActionKind,
  {
    title: string;
    caption: string;
    question: string;
    action: string;
    description: string;
    tone: 'warning' | 'info';
  }
> = {
  deactivate: {
    title: t.dialog.deactivateTitle,
    caption: t.dialog.deactivateCaption,
    question: t.dialog.deactivateQuestion,
    action: messages.common.deactivate,
    description: t.dialog.deactivateDescription,
    tone: 'warning',
  },
  activate: {
    title: t.dialog.activateTitle,
    caption: t.dialog.activateCaption,
    question: t.dialog.activateQuestion,
    action: t.actions.activateConfirm,
    description: t.dialog.activateDescription,
    tone: 'info',
  },
};

export interface PlanActionDialogProps {
  open: boolean;
  kind: PlanActionKind;
  onClose: () => void;
  onConfirm: () => void;
  isSaving: boolean;
  banner: ReactNode;
  target?: { name: string; meta: string } | null;
}

export const PlanActionDialog = ({
  open,
  kind,
  onClose,
  onConfirm,
  isSaving,
  banner,
  target = null,
}: PlanActionDialogProps) => (
  <Dialog
    className={kind === 'deactivate' ? 'dialog-icon-block' : 'dialog-icon-restart'}
    open={open}
    onClose={onClose}
    size="md"
    title={TEXT[kind].title}
    closeOnBackdropClick={false}
    showCloseButton={false}
    footer={
      <>
        <Button variant="outlined" disabled={isSaving} onClick={onClose}>
          {messages.common.cancel}
        </Button>
        <Button loading={isSaving} disabled={isSaving} onClick={onConfirm}>
          {TEXT[kind].action}
        </Button>
      </>
    }
  >
    {banner}
    <div className="users-roles-worker-dialog">
      {target !== null && (
        <div className="users-roles-worker-block">
          <span className="users-roles-worker-block-caption">{TEXT[kind].caption}</span>
          <strong>{target.name}</strong>
          <span>{target.meta}</span>
        </div>
      )}
      <p>{TEXT[kind].question}</p>
      <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone={TEXT[kind].tone}>
        <Icon name={TEXT[kind].tone} size={16} aria-hidden />
        {TEXT[kind].description}
      </p>
    </div>
  </Dialog>
);
