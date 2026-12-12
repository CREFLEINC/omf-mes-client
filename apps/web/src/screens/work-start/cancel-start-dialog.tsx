import { messages } from '@omf-mes/i18n';

import { PuButton, PuDialog, PuNote } from '../../patterns/pop-uniform';

const t = messages.workStart;

export const CancelStartDialog = ({
  workOrderNo,
  isSaving,
  error = null,
  onClose,
  onConfirm,
}: {
  workOrderNo: string;
  isSaving: boolean;
  error?: string | null;
  onClose: () => void;
  onConfirm: () => void;
}) => (
  <PuDialog
    title={t.cancelStart.title}
    onClose={onClose}
    footer={
      <>
        <PuButton onClick={onClose}>{messages.popUniform.dialog.close}</PuButton>
        <PuButton variant="primary" disabled={isSaving} onClick={onConfirm}>
          {isSaving ? t.actions.cancellingStart : t.cancelStart.confirm}
        </PuButton>
      </>
    }
  >
    {error !== null && <PuNote tone="bad">{error}</PuNote>}
    <p className="pu-dialog-text">{t.cancelStart.body(workOrderNo)}</p>
  </PuDialog>
);
