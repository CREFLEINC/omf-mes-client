import { messages } from '@omf-mes/i18n';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';

import { useApiClient } from './api-context';
import { usePopIdentity } from './pop-identity';
import { PuButton, PuDialog } from './pop-uniform';
import { runRequest } from './request';
import { confirmWorkerSession, useWorkerSession } from './worker-session';

/**
 * 교대 시각이 지나면 작업자를 한 번 다시 묻는다(작업자 관점 점검 2026-12-09 중-6).
 *
 * ⭐ **왜 필요한가.** 사번은 단말 앱을 끌 때까지 남는다(`worker-session`). 다음 근무자가 [전환]을 누르지 않고
 *    이어서 일하면 앞 사람 사번으로 실적이 기록된다.
 *
 * - 교대 시작 시각이 지났고, 지금 사번을 그보다 **먼저** 넣었으면 창을 띄운다.
 * - [계속 작업]은 확인한 순간을 지금으로 바꾼다 — 다음 교대 시각까지 다시 묻지 않는다.
 * - [작업자 변경]은 맨 위 줄 [전환]과 같은 일이다(부르는 쪽이 넘긴다).
 * - 하던 화면은 그대로 둔다. 창이 떠 있는 동안에는 스캔 · 자판 입력을 받지 않는다 — 누구 것으로 기록할지
 *   묻는 중이기 때문이다. [계속 작업]을 누르면 커서를 있던 칸으로 돌려준다.
 *
 * ⚠ **교대를 읽지 못하면 묻지 않는다**(종전 그대로). 서버가 단말에 교대 목록을 열지 않았거나 연결이 끊긴
 *    단말에서 까닭 없이 창이 뜨지 않게 한다.
 * ⚠ 교대 시각은 시간대 없는 공장 현지 시각이다. 단말 시계가 그 공장 시각이라고 본다(`terminal-clock` 과 같다).
 */
const t = messages.popChrome.shiftCheck;

/** 교대는 자주 바뀌지 않는다 — 10분마다 다시 읽으면 관리웹에서 고친 시각이 교대 한 번 안에 반영된다. */
const SHIFT_STALE_MS = 10 * 60 * 1000;
/** 한 공장의 교대는 두셋이다. 넉넉히 받는다. */
const SHIFT_PAGE_SIZE = 50;
/** 창은 교대 시각에서 이 시간 안에 뜬다. 분 단위 판정이라 더 자주 볼 까닭이 없다. */
const TICK_MS = 20_000;

const pad = (value: number): string => String(value).padStart(2, '0');

/**
 * 교대 시작 시각들(`HH:mm:ss`) 가운데 `now` 와 같거나 앞선 **가장 가까운 순간**. 오늘 시각이 아직 오지 않았으면
 * 어제의 그 시각으로 본다. 읽을 시각이 하나도 없으면 `null`.
 */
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

/** 이 단말 공장의 사용 중인 교대 시작 시각. 아직 모르거나 읽지 못했으면 `null`. */
const useShiftStartTimes = (enabled: boolean): readonly string[] | null => {
  const { client } = useApiClient();
  const { terminalId } = usePopIdentity();

  const query = useQuery({
    queryKey: ['pop', 'shift-start-times', terminalId] as const,
    /* 단말 토큰으로만 읽는다 — 서버가 그 단말의 공장으로 좁혀 답한다. */
    enabled: enabled && terminalId !== null,
    staleTime: SHIFT_STALE_MS,
    refetchInterval: SHIFT_STALE_MS,
    retry: false,
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/mdm/shifts', { params: { query: { page: 1, size: SHIFT_PAGE_SIZE } } }),
      );

      return data.items.filter((shift) => shift.isActive).map((shift) => shift.startTime);
    },
  });

  return query.data ?? null;
};

/** 단말 시계의 지금(ms). `active` 일 때만 흐른다. */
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

/** Esc 로는 닫지 않는다 — 두 단추 가운데 하나로 답해야 한다. */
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

  /*
   * 창이 뜨면 커서를 창 안 글로 옮긴다 — 뒤 화면의 스캔 칸이나 방금 누른 단추에 커서가 남아 있으면 스캔한 값이
   * 그대로 들어가거나 스캔 끝의 Enter 가 그 단추를 누른다. 창이 떠 있는 동안 뒤 화면이 커서를 가져가도(조회가
   * 끝나면 스캔 칸으로 등) 다시 창 안으로 옮긴다. [계속 작업]으로 닫으면 마지막에 있던 칸으로 돌려준다.
   * ⛔ 다른 창 안의 칸은 건드리지 않는다 — 이 창 위에 겹쳐 뜬 창이 입력을 받아야 한다.
   */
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

export const PopShiftWorkerCheck = ({
  onChangeWorker,
}: {
  /** [작업자 변경] — 맨 위 줄 [전환]과 같은 일을 한다. */
  onChangeWorker: () => void;
}) => {
  const session = useWorkerSession();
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
