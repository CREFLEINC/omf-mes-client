import { messages } from '@omf-mes/i18n';

import { PuConfirm } from '../../patterns/pop-uniform';

const t = messages.workHoldRegister;

export interface EndConfirmDialogProps {
  sessionNo: number;
  onConfirm: () => void;
  onClose: () => void;
}

export const EndConfirmDialog = ({ sessionNo, onConfirm, onClose }: EndConfirmDialogProps) => (
  <PuConfirm
    title={t.end.confirmTitle}
    confirmLabel={t.end.confirmAction}
    cancelLabel={t.end.keepWorking}
    onConfirm={onConfirm}
    onCancel={onClose}
  >
    {t.end.confirmBody(sessionNo)}
  </PuConfirm>
);
