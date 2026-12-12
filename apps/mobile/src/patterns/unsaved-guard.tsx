import { messages } from '@omf-mes/i18n';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import { useBackStep } from './back-step';
import { ConfirmDialog } from './confirm-dialog';

const t = messages.taskFlow.discard;

let ask: ((leave: () => void) => void) | null = null;

export const hasUnsavedWork = (): boolean => ask !== null;

export const leaveWith = (leave: () => void): void => {
  if (ask === null) {
    leave();
    return;
  }

  ask(leave);
};

export interface UnsavedGuardOptions {
  back?: boolean;
}

export const useUnsavedGuard = (
  dirty: boolean,
  onDiscard: () => void,
  { back = true }: UnsavedGuardOptions = {},
): ReactNode => {
  const [asking, setAsking] = useState<{ leave: (() => void) | null } | null>(null);
  const discard = useRef(onDiscard);
  discard.current = onDiscard;

  useBackStep(dirty && back, () => {
    setAsking({ leave: null });
  });
  useBackStep(asking !== null, () => {
    setAsking(null);
  });

  useEffect(() => {
    if (!dirty) {
      return;
    }

    const mine = (leave: () => void) => {
      setAsking({ leave });
    };

    ask = mine;

    return () => {
      if (ask === mine) {
        ask = null;
      }
    };
  }, [dirty]);

  useEffect(() => {
    if (!dirty) {
      setAsking(null);
    }
  }, [dirty]);

  return (
    <ConfirmDialog
      open={asking !== null}
      title={t.title}
      cancelLabel={t.cancel}
      proceedLabel={t.proceed}
      onCancel={() => {
        setAsking(null);
      }}
      onProceed={() => {
        const leave = asking?.leave ?? null;

        setAsking(null);

        if (leave === null) {
          discard.current();
        } else {
          leave();
        }
      }}
    >
      {t.body}
    </ConfirmDialog>
  );
};
