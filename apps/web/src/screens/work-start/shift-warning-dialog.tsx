import { messages } from '@omf-mes/i18n';

import { PuButton, PuDialog } from '../../patterns/pop-uniform';
import type { Shift } from './shift';

const t = messages.workStart;

const clockText = (text: string): string => text.slice(0, 5);

export const ShiftWarningDialog = ({
  workOrderNo,
  shift,
  onClose,
  onConfirm,
}: {
  workOrderNo: string;
  shift: Shift;
  onClose: () => void;
  onConfirm: () => void;
}) => (
  <PuDialog
    title={t.shiftWarning.title}
    onClose={onClose}
    footer={
      <>
        <PuButton onClick={onClose}>{messages.popUniform.dialog.close}</PuButton>
        <PuButton variant="primary" onClick={onConfirm}>
          {t.shiftWarning.confirm}
        </PuButton>
      </>
    }
  >
    <p className="pu-dialog-text">
      <b>{workOrderNo}</b>{' '}
      {t.selection.shiftMismatch(
        shift.shiftName,
        `${clockText(shift.startTime)} ~ ${clockText(shift.endTime)}`,
      )}
    </p>
    <p className="pu-dialog-text">{t.shiftWarning.question}</p>
  </PuDialog>
);
