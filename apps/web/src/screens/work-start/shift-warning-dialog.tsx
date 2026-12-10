import { messages } from '@omf-mes/i18n';

import { PuButton, PuDialog } from '../../patterns/pop-uniform';
import type { Shift } from './shift';

const t = messages.workStart;

/** `08:00:00` → `08:00`. */
const clockText = (text: string): string => text.slice(0, 5);

/**
 * 계획 시간이 W/O 교대 시간 밖일 때 [작업 시작]을 누르면 뜨는 확인 창(omf-all-around#484 · 사용자 지시 2026-12-10).
 * 막지 않는다 — [작업 시작]을 누르면 그대로 시작하고, [닫기]는 아무것도 하지 않는다.
 */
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
