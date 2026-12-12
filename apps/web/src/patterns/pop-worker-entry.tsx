import { Button } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { useWorkerLookup } from '../screens/work-start/queries';
import { assignedAtText } from '../screens/work-start/terminal-clock';
import { verifyWorker } from '../screens/work-start/worker-verify';
import { WorkerNoDialog } from './worker-no-dialog';
import { setWorkerSession } from './worker-session';

const t = messages.popChrome.workerNoDialog;

export interface PopWorkerEntry {
  isMissing: boolean;
  open: () => void;
  dialog: ReactNode;
}

export const usePopWorkerEntry = (
  workerNo: string | null,
  onVerified?: () => void,
): PopWorkerEntry => {
  const isMissing = workerNo === null;
  const [isOpen, setOpen] = useState(isMissing);
  const [submittedWorkerNo, setSubmittedWorkerNo] = useState<string | null>(null);
  const lookup = useWorkerLookup(submittedWorkerNo);
  const verified = useMemo(
    () =>
      submittedWorkerNo !== null && lookup.data !== undefined
        ? verifyWorker(lookup.data, submittedWorkerNo, null)
        : null,
    [lookup.data, submittedWorkerNo],
  );
  const error = ((): string | null => {
    if (submittedWorkerNo === null) return null;
    if (lookup.isError) return t.lookupFailed;
    if (verified?.kind === 'unknown') return t.unknown;
    if (verified?.kind === 'inactive') return t.inactive;

    return null;
  })();
  const onVerifiedRef = useRef(onVerified);
  onVerifiedRef.current = onVerified;

  useEffect(() => {
    if (verified?.kind !== 'ok') return;

    setWorkerSession({
      worker: verified.worker,
      assignedAt: assignedAtText(new Date()),
      isOtherPlant: verified.isOtherPlant,
    });
    setSubmittedWorkerNo(null);
    setOpen(false);
    onVerifiedRef.current?.();
  }, [verified]);

  const open = (): void => {
    setSubmittedWorkerNo(null);
    setOpen(true);
  };

  const dialog = (
    <WorkerNoDialog
      open={isOpen && isMissing}
      title={t.title}
      confirmLabel={t.confirm}
      cancelLabel={t.cancel}
      isChecking={submittedWorkerNo !== null && lookup.isFetching}
      error={error}
      errorAction={
        lookup.isError ? (
          <Button
            type="button"
            variant="outlined"
            size="sm"
            onClick={() => {
              void lookup.refetch();
            }}
          >
            {t.retry}
          </Button>
        ) : undefined
      }
      onCancel={() => {
        setSubmittedWorkerNo(null);
        setOpen(false);
      }}
      onSubmit={setSubmittedWorkerNo}
      onDraftChange={() => {
        setSubmittedWorkerNo(null);
      }}
    />
  );

  return { isMissing, open, dialog };
};
