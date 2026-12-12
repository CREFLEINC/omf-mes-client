import { Button, Dialog, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

const t = messages.routing;

export type RoutingTransitionKind = 'confirm' | 'obsolete' | 'discard';

export interface TransitionConfirmDialogProps {
  open: boolean;
  kind: RoutingTransitionKind;
  revisionLabel: string;
  itemLabel: string;
  onClose: () => void;
  onConfirm: () => void;
  isSaving: boolean;
  banner: ReactNode;
}

export const TransitionConfirmDialog = ({
  open,
  kind,
  revisionLabel,
  itemLabel,
  onClose,
  onConfirm,
  isSaving,
  banner,
}: TransitionConfirmDialogProps) => (
  <Dialog
    className={
      kind === 'confirm'
        ? 'dialog-icon-check'
        : kind === 'obsolete'
          ? 'dialog-icon-delete'
          : 'dialog-icon-undo'
    }
    open={open}
    onClose={onClose}
    size="sm"
    title={
      kind === 'confirm'
        ? t.dialog.confirmTitle
        : kind === 'obsolete'
          ? t.dialog.obsoleteTitle(revisionLabel)
          : t.dialog.discardTitle(revisionLabel)
    }
    closeOnBackdropClick={false}
    showCloseButton={false}
    footer={
      <>
        <Button variant="outlined" onClick={onClose}>
          {messages.common.cancel}
        </Button>
        <Button loading={isSaving} disabled={isSaving} onClick={onConfirm}>
          {kind === 'confirm'
            ? t.actions.confirm
            : kind === 'obsolete'
              ? t.actions.obsolete
              : t.actions.discard}
        </Button>
      </>
    }
  >
    {banner}
    <div className="users-roles-worker-dialog">
      {revisionLabel !== '' && (
        <div className="users-roles-worker-block">
          <span className="users-roles-worker-block-caption">
            {kind === 'confirm'
              ? t.dialog.confirmCaption
              : kind === 'obsolete'
                ? t.dialog.obsoleteCaption
                : t.dialog.discardCaption}
          </span>
          <strong>{revisionLabel}</strong>
          <span>{itemLabel}</span>
        </div>
      )}
      <p>
        {kind === 'confirm'
          ? t.dialog.confirmQuestion
          : kind === 'obsolete'
            ? t.dialog.obsoleteQuestion
            : t.dialog.discardQuestion}
      </p>
      <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="warning">
        <Icon name="warning" size={16} aria-hidden />
        {kind === 'confirm'
          ? t.dialog.confirmDescription
          : kind === 'obsolete'
            ? t.dialog.obsoleteDescription
            : t.dialog.discardDescription}
      </p>
      {kind === 'obsolete' && (
        <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="info">
          <Icon name="info" size={16} aria-hidden />
          {t.dialog.obsoleteNote}
        </p>
      )}
    </div>
  </Dialog>
);
