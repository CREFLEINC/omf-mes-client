import { Button, Dialog } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

const t = messages.routing.values;

export interface SetDefaultDialogProps {
  revisionLabel: string;
  isSaving: boolean;
  banner: ReactNode;
  onClose: () => void;
  onConfirm: () => void;
}

export const SetDefaultDialog = ({
  revisionLabel,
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
    title={t.setDefaultTitle}
    showCloseButton={false}
    footer={
      <>
        <Button variant="outlined" onClick={onClose}>
          {messages.common.cancel}
        </Button>
        <Button loading={isSaving} disabled={isSaving} onClick={onConfirm}>
          {t.setDefaultConfirm}
        </Button>
      </>
    }
  >
    {banner}
    <p className="routing-set-default-question">{t.setDefaultQuestion(revisionLabel)}</p>
    <p>{t.setDefaultDescription}</p>
  </Dialog>
);
