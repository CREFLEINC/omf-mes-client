import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { usePopIdentity } from '../../patterns/pop-identity';
import { PuButton, puToast } from '../../patterns/pop-uniform';
import { serverReasonOf } from '../../patterns/server-reason';
import { useWorkerSession } from '../../patterns/worker-session';
import { CancelStartDialog } from './cancel-start-dialog';
import { useCancelStart } from './mutations';
import { useOpenSession } from './queries';

const t = messages.workStart;

export const CancelStartButton = ({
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
      <PuButton
        disabled={workerNo === null}
        onClick={() => {
          cancelStart.reset();
          setOpen(true);
        }}
      >
        {t.actions.cancelStart}
      </PuButton>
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
