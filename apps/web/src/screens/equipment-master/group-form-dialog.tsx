import { Button, Dialog } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

const t = messages.equipmentMaster;

export interface GroupFormDialogProps {
  children: ReactNode;
  canRegister: boolean;
  isSaving: boolean;
  onCancel: () => void;
  onRegister: () => void;
}

export const GroupFormDialog = ({
  children,
  canRegister,
  isSaving,
  onCancel,
  onRegister,
}: GroupFormDialogProps) => (
  <Dialog
    className="dialog-icon-add"
    open
    onClose={onCancel}
    closeOnBackdropClick={false}
    title={t.form.createTitle}
    footer={
      <>
        <Button variant="outlined" disabled={isSaving} onClick={onCancel}>
          {messages.common.cancel}
        </Button>
        <Button loading={isSaving} disabled={!canRegister || isSaving} onClick={onRegister}>
          {t.actions.register}
        </Button>
      </>
    }
  >
    {children}
  </Dialog>
);
