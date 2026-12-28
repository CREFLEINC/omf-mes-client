import { messages } from '@omf-mes/i18n';
import { useRef, useState } from 'react';

import { toApiError } from '../../patterns/request';
import {
  blockersOfConflict,
  completeFailureOf,
  isAlreadyCompleted,
  serverMessageOf,
  type Completion,
  type CompletionBlocker,
  type CompletionResult,
} from './model';
import { useCompleteShipment } from './queries';

const t = messages.popShipmentComplete.failure;

export const useCompleteRun = ({
  onDone,
  onBlocked,
  reread,
}: {
  onDone: (result: CompletionResult) => void;
  onBlocked: (completion: Completion, blockers: CompletionBlocker[]) => void;
  reread: (completion: Completion, onRead: (fresh: Completion) => void) => void;
}) => {
  const complete = useCompleteShipment();
  const [failure, setFailure] = useState<string | null>(null);
  const sending = useRef(false);

  const run = (completion: Completion, workerNo: string): void => {
    if (complete.isPending || sending.current) return;
    sending.current = true;
    setFailure(null);
    complete.mutate(
      { completion, workerNo },
      {
        onSettled: () => {
          sending.current = false;
        },
        onSuccess: (result) => {
          complete.resetKey();
          onDone(result);
        },
        onError: (error) => {
          const apiError = toApiError(error);
          const reason = completeFailureOf(apiError);
          const message = serverMessageOf(apiError);
          const withMessage = (base: string): string =>
            message === null || message === base ? base : t.withMessage(base, message);
          if (reason === 'network' || reason === 'other') {
            setFailure(reason === 'network' ? t.network : withMessage(t.other));
            return;
          }
          complete.resetKey();
          const blockers = reason === 'blocked' ? blockersOfConflict(apiError) : null;
          if (blockers !== null) {
            setFailure(t.blocked);
            onBlocked(completion, blockers);
            return;
          }
          if (reason === 'blocked') setFailure(t.blocked);
          if (reason === 'changed') setFailure(withMessage(t.changed));
          reread(completion, (fresh) => {
            if (reason === 'alreadyCompleted' && !isAlreadyCompleted(fresh)) {
              setFailure(withMessage(t.alreadyNotDone));
            }
          });
        },
      },
    );
  };

  return {
    run,
    failure,
    clearFailure: (): void => {
      setFailure(null);
    },
    isPending: complete.isPending,
    resetKey: complete.resetKey,
  };
};
