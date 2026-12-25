import { messages } from '@omf-mes/i18n';
import { useCallback, useEffect, useState } from 'react';

import { useIsOnline } from './connection';
import { KeypadPanel, type WorkerNoFields } from './keypad-panel';
import { PcLoginForm } from './pc-login-form';
import { readOutboxSize, readWorkerDirectory, writeWorkerDirectory } from './pop-bridge';
import { useTerminal, useWorkerDirectory, useWorkerLookup } from './queries';
import { pickExact, verifyWorker, type WorkerResponse } from './verify';
import { looksUnusual } from './worker-no';
import { usePopIdentity } from '../../../patterns/pop-identity';
import { PuButton, PuDialog, PuNote, puToast } from '../../../patterns/pop-uniform';
import { usePopViewMode } from '../../../patterns/pop-view-mode';
import { setWorkerSession } from '../../../patterns/worker-session';
import './uniform.css';

const t = messages.workerAssignment;

interface Submitted {
  workerNo: string;
  offline: boolean;
}

const formatAssignedAt = (now: Date): string =>
  now.toLocaleString('ko-KR', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

export const PopLoginDialog = ({ onClose }: { onClose: () => void }) => {
  const [workerNo, setWorkerNo] = useState('');
  const [submitted, setSubmitted] = useState<Submitted | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isUnusualShown, setUnusualShown] = useState(false);
  const [pendingQueue, setPendingQueue] = useState(0);

  const { terminalId, warehouseId } = usePopIdentity();
  const isPc = usePopViewMode(warehouseId) === 'pc';
  const terminal = useTerminal(terminalId);
  const isOnline = useIsOnline();
  const homePlantId = terminal.data?.plantId ?? null;

  useEffect(() => {
    void readOutboxSize().then(setPendingQueue);
  }, []);

  const directory = useWorkerDirectory(homePlantId, isOnline);
  const directoryData = directory.data;

  useEffect(() => {
    if (directoryData === undefined) return;

    void writeWorkerDirectory(homePlantId, directoryData, new Date().toISOString());
  }, [directoryData, homePlantId]);

  const lookup = useWorkerLookup(
    submitted !== null && !submitted.offline ? submitted.workerNo : null,
  );
  const lookupData = lookup.data;

  const settle = useCallback(
    (found: WorkerResponse | undefined) => {
      const result = verifyWorker(found, homePlantId);

      setSubmitted(null);

      if (result.kind === 'unknown') {
        setError(t.error.unknown);
        return;
      }

      if (result.kind === 'inactive') {
        setError(t.error.inactive);
        return;
      }

      setError(null);
      setWorkerNo('');
      if (result.isOtherPlant) puToast(t.current.otherPlant, 'warn');
      setWorkerSession({
        worker: result.worker,
        assignedAt: formatAssignedAt(new Date()),
        isOtherPlant: result.isOtherPlant,
      });
      onClose();
    },
    [homePlantId, onClose],
  );

  useEffect(() => {
    if (submitted === null || submitted.offline || lookupData === undefined) return;

    settle(pickExact(lookupData, submitted.workerNo));
  }, [submitted, lookupData, settle]);

  useEffect(() => {
    if (submitted === null || !submitted.offline) return;

    let cancelled = false;

    void readWorkerDirectory(homePlantId).then((cached) => {
      if (cancelled) return;

      if (cached === null) {
        setSubmitted(null);
        setError(t.error.noDirectory);
        return;
      }

      settle(pickExact(cached, submitted.workerNo));
    });

    return () => {
      cancelled = true;
    };
  }, [submitted, homePlantId, settle]);

  useEffect(() => {
    if (submitted === null || submitted.offline || !lookup.isError) return;

    setSubmitted(null);
    setError(t.error.lookupFailed);
  }, [submitted, lookup.isError]);

  const fields: WorkerNoFields = {
    workerNo,
    onChange: (value) => {
      setUnusualShown(false);
      setError(null);
      setWorkerNo(value);
    },
    onSubmit: () => {
      if (submitted !== null) return;
      setError(null);
      if (looksUnusual(workerNo)) {
        setUnusualShown(true);
        return;
      }
      setSubmitted({ workerNo, offline: !isOnline });
    },
    isChecking: submitted !== null && (submitted.offline || lookup.isFetching),
    error,
    offlineNote: isOnline ? null : t.offline.note,
    isUnusualShown,
  };
  const pendingNote =
    pendingQueue > 0 ? <PuNote tone="warn">{t.current.pendingQueue(pendingQueue)}</PuNote> : null;

  if (isPc) {
    return (
      <PcLoginForm {...fields} onClose={onClose}>
        {pendingNote}
      </PcLoginForm>
    );
  }

  return (
    <PuDialog
      ariaLabel={t.input.heading}
      onClose={onClose}
      footer={<PuButton onClick={onClose}>{messages.common.close}</PuButton>}
    >
      <div className="wa-login">
        <KeypadPanel {...fields} confirmedWorkerNo={null} />
        {pendingNote}
      </div>
    </PuDialog>
  );
};
