import { messages } from '@omf-mes/i18n';

import { PuButton, PuDialog } from '../../patterns/pop-uniform';

const t = messages.workStart;

/**
 * [작업 시작 취소] 확인 창(omf-all-around#484). 되돌릴 수 없는 쓰기라 한 번 더 묻는다 — 무엇이 되는지와 안 되는 경우를 함께 말한다.
 * 창 단추는 [닫기]다 — 「취소」라고 적으면 «시작 취소»와 헷갈린다.
 */
export const CancelStartDialog = ({
  workOrderNo,
  isSaving,
  onClose,
  onConfirm,
}: {
  workOrderNo: string;
  isSaving: boolean;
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
    <p>{t.cancelStart.body(workOrderNo)}</p>
  </PuDialog>
);
