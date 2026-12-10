import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { usePopIdentity } from '../../patterns/pop-identity';
import { puToast } from '../../patterns/pop-uniform';
import { serverReasonOf } from '../../patterns/server-reason';
import { useWorkerSession } from '../../patterns/worker-session';
import { CancelStartDialog } from './cancel-start-dialog';
import { useCancelStart } from './mutations';
import { useOpenSession } from './queries';

const t = messages.workStart;

/**
 * 작업 단계 줄 오른쪽 [작업 시작 취소](omf-all-around#484 · 사용자 지시 2026-12-10). 시작하면 바로 자재 투입으로 넘어가므로,
 * 작업지시 선택 화면에만 두면 시작한 직후에 찾을 수 없다. 세우는 조건은 작업 시작 화면과 같다 — 이 단말이 연 첫 작업이고 지금 작업 중.
 * 기록이 있는지는 서버가 판정해 까닭과 함께 거절한다. 취소되면 작업지시 선택으로 돌아간다.
 */
export const CancelStartStep = ({
  workOrderId,
  workOrderNo,
  onCancelled,
}: {
  workOrderId: number;
  workOrderNo: string;
  onCancelled: () => void;
}) => {
  const identity = usePopIdentity();
  const workerSession = useWorkerSession();
  const workerNo = identity.workerNo ?? workerSession?.worker.workerNo ?? null;
  const openSession = useOpenSession(workOrderId, true);
  const [open, setOpen] = useState(false);
  const cancelStart = useCancelStart({
    workerNo: workerNo ?? '',
    onSuccess: () => {
      setOpen(false);
      puToast(t.result.startCancelled(workOrderNo));
      onCancelled();
    },
  });

  const session = openSession.data ?? null;
  const canCancel =
    session !== null &&
    identity.terminalId !== null &&
    session.terminalId === identity.terminalId &&
    session.statusCode === 'RUNNING' &&
    session.sessionNo === 1;
  if (!canCancel) return null;

  return (
    <>
      <button
        type="button"
        className="pop-work-steps__during"
        disabled={workerNo === null}
        onClick={() => {
          cancelStart.reset();
          setOpen(true);
        }}
      >
        {t.actions.cancelStart}
      </button>
      {open && (
        <CancelStartDialog
          workOrderNo={workOrderNo}
          isSaving={cancelStart.isSaving}
          error={
            cancelStart.error === null
              ? null
              : [t.result.cancelStartFailed, serverReasonOf(cancelStart.error)]
                  .filter((line) => line !== null)
                  .join(' ')
          }
          onClose={() => {
            setOpen(false);
          }}
          onConfirm={() => {
            cancelStart.write({ workSessionId: session.workSessionId });
          }}
        />
      )}
    </>
  );
};
