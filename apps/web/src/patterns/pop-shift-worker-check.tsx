import { messages } from '@omf-mes/i18n';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';

import { useApiClient } from './api-context';
import { usePopIdentity } from './pop-identity';
import { PuButton, PuDialog } from './pop-uniform';
import { runRequest } from './request';
import { confirmWorkerSession, useWorkerSession } from './worker-session';
import { fetchAllPages } from './fetch-all-pages';

const t = messages.popChrome.shiftCheck;

const SHIFT_STALE_MS = 10 * 60 * 1000;
const TICK_MS = 20_000;

const pad = (value: number): string => String(value).padStart(2, '0');

export const latestShiftStart = (startTimes: readonly string[], now: Date): Date | null => {
  let latest: Date | null = null;

  for (const text of startTimes) {
    const match = /^(\d{1,2}):(\d{2})(?::(\d{2}))?/u.exec(text);
    if (match === null) continue;
    const hour = Number(match[1]);
    const minute = Number(match[2]);
    const second = Number(match[3] ?? '0');
    if (hour > 23 || minute > 59 || second > 59) continue;

    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute, second);
    if (start.getTime() > now.getTime()) start.setDate(start.getDate() - 1);
    if (latest === null || start.getTime() > latest.getTime()) latest = start;
  }

  return latest;
};

const useShiftStartTimes = (enabled: boolean): readonly string[] | null => {
  const { client } = useApiClient();
  const { terminalId } = usePopIdentity();

  const query = useQuery({
    queryKey: ['pop', 'shift-start-times', terminalId] as const,
    enabled: enabled && terminalId !== null,
    staleTime: SHIFT_STALE_MS,
    refetchInterval: SHIFT_STALE_MS,
    retry: false,
    queryFn: async ({ signal }) => {
      const data = await fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/mdm/shifts', {
            params: { query: { page, size } },
            signal,
          }),
        ),
      );

      return data.items.filter((shift) => shift.isActive).map((shift) => shift.startTime);
    },
  });

  return query.data ?? null;
};

const useTick = (active: boolean): number => {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!active) return undefined;
    setNow(Date.now());
    const timer = globalThis.setInterval(() => {
      setNow(Date.now());
    }, TICK_MS);

    return () => {
      globalThis.clearInterval(timer);
    };
  }, [active]);

  return now;
};

const stay = (): void => undefined;

const CheckDialog = ({
  time,
  worker,
  onChangeWorker,
}: {
  time: string;
  worker: string;
  onChangeWorker: () => void;
}) => {
  const textRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    const text = textRef.current;
    let outside = document.activeElement;
    text?.focus({ preventScroll: true });

    const keepInside = (event: FocusEvent): void => {
      const target = event.target;
      if (!(target instanceof HTMLElement) || target.closest('[role="dialog"]') !== null) return;
      outside = target;
      text?.focus({ preventScroll: true });
    };
    document.addEventListener('focusin', keepInside);

    return () => {
      document.removeEventListener('focusin', keepInside);
      if (outside instanceof HTMLElement && outside.isConnected) {
        outside.focus({ preventScroll: true });
      }
    };
  }, []);

  return (
    <PuDialog
      title={t.title}
      onClose={stay}
      footer={
        <>
          <PuButton onClick={onChangeWorker}>{t.change}</PuButton>
          <PuButton variant="primary" onClick={confirmWorkerSession}>
            {t.keep}
          </PuButton>
        </>
      }
    >
      <p ref={textRef} className="pu-dialog-text" tabIndex={-1}>
        {t.body(time, worker)}
      </p>
    </PuDialog>
  );
};

export const PopShiftWorkerCheck = ({ onChangeWorker }: { onChangeWorker: () => void }) => {
  const { warehouseId = null } = usePopIdentity();
  const workerSession = useWorkerSession();
  const session = warehouseId === null ? workerSession : null;
  const startTimes = useShiftStartTimes(session !== null);
  const now = useTick(session !== null && startTimes !== null && startTimes.length > 0);

  if (session === null || startTimes === null || session.confirmedAtMs === undefined) return null;
  const start = latestShiftStart(startTimes, new Date(now));
  if (start === null || start.getTime() <= session.confirmedAtMs) return null;

  return (
    <CheckDialog
      time={`${pad(start.getHours())}:${pad(start.getMinutes())}`}
      worker={messages.popChrome.header.workerLabel(
        session.worker.workerNo,
        session.worker.workerName,
      )}
      onChangeWorker={onChangeWorker}
    />
  );
};
