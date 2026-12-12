import { Button, Dialog } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

const t = messages.itemExtendedAttrs.bom;

export interface SetDefaultDialogProps {
  bomName: string;
  isSaving: boolean;
  banner: ReactNode;
  onClose: () => void;
  onConfirm: () => void;
}

export const SetDefaultDialog = ({
  bomName,
  isSaving,
  banner,
  onClose,
  onConfirm,
}: SetDefaultDialogProps) => (
  <Dialog
    className="dialog-icon-check"
    open
    onClose={onClose}
    size="sm"
    title={`${t.dialog.setDefaultTitle} — ${bomName}`}
    footer={
      <>
        <Button variant="outlined" onClick={onClose}>
          {messages.common.cancel}
        </Button>
        <Button loading={isSaving} disabled={isSaving} onClick={onConfirm}>
          {t.dialog.setDefaultConfirm}
        </Button>
      </>
    }
  >
    {banner}
    <p>{t.dialog.setDefaultDescription}</p>
  </Dialog>
);
