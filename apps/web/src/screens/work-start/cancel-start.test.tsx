import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { setWorkerSession } from '../../patterns/worker-session';
import { TERMINAL_ID, WORKER, WORK_ORDER, renderScreen } from './screen-harness';

const t = messages.workStart;

const selectName = (workOrderNo: string): string => t.list.select(workOrderNo);

const enterWorkerNo = async (user: ReturnType<typeof renderScreen>['user'], workerNo: string) => {
  if (screen.queryByRole('dialog', { name: t.worker.dialogTitle }) === null) {
    await user.click(screen.getByRole('button', { name: t.worker.open }));
  }
  const dialog = await screen.findByRole('dialog', { name: t.worker.dialogTitle });
  for (const digit of workerNo) {
    await user.click(within(dialog).getByRole('button', { name: digit }));
  }
  await user.click(within(dialog).getByRole('button', { name: t.worker.confirm }));
};

/* 단말이 들고 있는 사번은 화면 밖 «단일 자리»다 — 감지기 사이에 새지 않게 비운다. */
beforeEach(() => {
  setWorkerSession(null);
});
afterEach(() => {
  setWorkerSession(null);
});

const IN_PROGRESS = { ...WORK_ORDER, statusCode: 'IN_PROGRESS' };

const OPEN_SESSION = {
  workSessionId: 9801,
  workOrderId: WORK_ORDER.workOrderId,
  sessionNo: 1,
  terminalId: TERMINAL_ID,
  startedAt: '2026-09-02T08:10:00+09:00',
  statusCode: 'RUNNING',
};

const pick = async (rendered: ReturnType<typeof renderScreen>) => {
  await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) });
  await enterWorkerNo(rendered.user, WORKER.workerNo);
  await rendered.user.click(
    await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) }),
  );
  await screen.findByRole('button', { name: t.actions.continueToSession });
};

describe('P-02-01 작업 시작 취소(omf-all-around#484)', () => {
  it('이 단말이 연 첫 작업이면 [작업 시작 취소]가 서고, 확인하면 그 세션을 취소한다', async () => {
    const rendered = renderScreen({ workOrders: [IN_PROGRESS], openSessions: [OPEN_SESSION] });
    await pick(rendered);

    await rendered.user.click(screen.getByRole('button', { name: t.actions.cancelStart }));
    const dialog = await screen.findByRole('dialog', { name: t.cancelStart.title });
    expect(dialog).toHaveTextContent(t.cancelStart.body(WORK_ORDER.workOrderNo));

    await rendered.user.click(within(dialog).getByRole('button', { name: t.cancelStart.confirm }));

    expect(
      await screen.findByText(t.result.startCancelled(WORK_ORDER.workOrderNo)),
    ).toBeInTheDocument();
    const sent = rendered.recorded.bodies.filter((body) => body.url.endsWith(':cancel-start'));
    expect(sent.map((body) => body.url)).toEqual(['/production/work-sessions/9801:cancel-start']);
    expect(sent[0]?.headers['x-worker-no']).toBe(WORKER.workerNo);
    expect(sent[0]?.headers['idempotency-key']).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: t.cancelStart.title })).not.toBeInTheDocument();
  });

  it('[닫기]는 아무것도 보내지 않는다', async () => {
    const rendered = renderScreen({ workOrders: [IN_PROGRESS], openSessions: [OPEN_SESSION] });
    await pick(rendered);

    await rendered.user.click(screen.getByRole('button', { name: t.actions.cancelStart }));
    const dialog = await screen.findByRole('dialog', { name: t.cancelStart.title });
    await rendered.user.click(
      within(dialog).getByRole('button', { name: messages.popUniform.dialog.close }),
    );

    expect(screen.queryByRole('dialog', { name: t.cancelStart.title })).not.toBeInTheDocument();
    expect(rendered.recorded.urls.some((url) => url.includes(':cancel-start'))).toBe(false);
  });

  it('서버가 거절하면 창을 닫고 까닭을 빨간 줄로 보인다', async () => {
    const reason =
      '이미 실적·자재 투입·불량 등 기록이 있어 시작을 취소할 수 없습니다. 생산 작업 화면에서 작업을 종료하세요.';
    const rendered = renderScreen({
      workOrders: [IN_PROGRESS],
      openSessions: [OPEN_SESSION],
      cancelStartLockedMessage: reason,
    });
    await pick(rendered);

    await rendered.user.click(screen.getByRole('button', { name: t.actions.cancelStart }));
    const dialog = await screen.findByRole('dialog', { name: t.cancelStart.title });
    await rendered.user.click(within(dialog).getByRole('button', { name: t.cancelStart.confirm }));

    expect(await screen.findByText(`${t.result.cancelStartFailed} ${reason}`)).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: t.cancelStart.title })).not.toBeInTheDocument();
    });
  });

  it.each([
    ['다른 단말이 연 작업', { ...OPEN_SESSION, terminalId: 9194 }],
    ['다시 시작한 작업(둘째 세션)', { ...OPEN_SESSION, sessionNo: 2 }],
    ['중단된 세션', { ...OPEN_SESSION, statusCode: 'STOPPED' }],
  ])('%s 에는 [작업 시작 취소]를 두지 않는다', async (_name, session) => {
    const rendered = renderScreen({ workOrders: [IN_PROGRESS], openSessions: [session] });
    await pick(rendered);

    expect(screen.queryByRole('button', { name: t.actions.cancelStart })).not.toBeInTheDocument();
  });

  it('시작 전 W/O 에는 [작업 시작 취소]가 없다', async () => {
    const rendered = renderScreen();
    await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) });
    await enterWorkerNo(rendered.user, WORKER.workerNo);
    await rendered.user.click(
      await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) }),
    );

    await screen.findByRole('button', { name: t.actions.start });
    expect(screen.queryByRole('button', { name: t.actions.cancelStart })).not.toBeInTheDocument();
  });
});

describe('P-02-01 목록 주간/야간 · 계획 시간 확인(omf-all-around#484)', () => {
  const DAY = {
    shiftId: 41,
    plantId: 1,
    shiftCode: 'D',
    shiftName: '주간',
    startTime: '08:00:00',
    endTime: '20:00:00',
    crossesMidnight: false,
    isActive: true,
    breaks: [],
  };
  const NIGHT = {
    shiftId: 42,
    plantId: 1,
    shiftCode: 'N',
    shiftName: '야간',
    startTime: '20:00:00',
    endTime: '08:00:00',
    crossesMidnight: true,
    isActive: true,
    breaks: [],
  };
  /* 공장 시각(+07:00) 09:00 ~ 17:00 — 주간 안이다. */
  const DAY_PLAN = {
    plannedStartAt: '2026-09-02T09:00:00+07:00',
    plannedEndAt: '2026-09-02T17:00:00+07:00',
  };

  it('교대를 정한 W/O 카드에 교대 이름이 보이고, 야간은 어두운 칩이다', async () => {
    renderScreen({
      shifts: [DAY, NIGHT],
      workOrders: [
        { ...WORK_ORDER, ...DAY_PLAN, plannedShiftId: 41 },
        {
          ...WORK_ORDER,
          workOrderId: 8102,
          workOrderNo: 'SYN-WO-0102',
          plannedShiftId: 42,
          plannedStartAt: '2026-09-02T21:00:00+07:00',
          plannedEndAt: '2026-09-03T05:00:00+07:00',
        },
      ],
    });

    const day = await screen.findByRole('button', { name: selectName('SYN-WO-0101') });
    const night = screen.getByRole('button', { name: selectName('SYN-WO-0102') });
    expect(await within(day).findByText('주간')).not.toHaveClass('is-night');
    expect(within(night).getByText('야간')).toHaveClass('ws-shift', 'is-night');
    expect(screen.queryByText(t.list.shiftMismatchBadge)).not.toBeInTheDocument();
  });

  it('계획 시간이 교대 시간 밖이면 카드에 「시간 확인」, [작업 시작]을 누르면 확인 창이 뜨고 — [닫기]는 시작하지 않는다', async () => {
    const rendered = renderScreen({
      shifts: [DAY, NIGHT],
      workOrders: [{ ...WORK_ORDER, ...DAY_PLAN, plannedShiftId: 42 }],
    });

    const card = await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) });
    expect(await within(card).findByText(t.list.shiftMismatchBadge)).toBeInTheDocument();

    await enterWorkerNo(rendered.user, WORKER.workerNo);
    await rendered.user.click(card);
    /* 「선택한 작업지시」 안에는 문구를 두지 않는다 — 시작할 때 창이 말한다. */
    const sentence = t.selection.shiftMismatch('야간', '20:00 ~ 08:00');
    expect(screen.queryByText(sentence, { exact: false })).not.toBeInTheDocument();

    const start = screen.getByRole('button', { name: t.actions.start });
    await waitFor(() => {
      expect(start).toBeEnabled();
    });
    await rendered.user.click(start);

    const dialog = await screen.findByRole('dialog', { name: t.shiftWarning.title });
    expect(dialog).toHaveTextContent(sentence);
    await rendered.user.click(
      within(dialog).getByRole('button', { name: messages.popUniform.dialog.close }),
    );
    expect(screen.queryByRole('dialog', { name: t.shiftWarning.title })).not.toBeInTheDocument();
    expect(rendered.recorded.bodies.some((body) => body.url === '/production/work-sessions')).toBe(
      false,
    );
  });

  it('확인 창에서 [작업 시작]을 누르면 그대로 시작한다', async () => {
    const rendered = renderScreen({
      shifts: [DAY, NIGHT],
      workOrders: [{ ...WORK_ORDER, ...DAY_PLAN, plannedShiftId: 42 }],
    });

    await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) });
    await enterWorkerNo(rendered.user, WORKER.workerNo);
    await rendered.user.click(
      screen.getByRole('button', { name: selectName(WORK_ORDER.workOrderNo) }),
    );
    const start = screen.getByRole('button', { name: t.actions.start });
    await waitFor(() => {
      expect(start).toBeEnabled();
    });
    await rendered.user.click(start);
    const dialog = await screen.findByRole('dialog', { name: t.shiftWarning.title });
    await rendered.user.click(within(dialog).getByRole('button', { name: t.shiftWarning.confirm }));

    expect(await screen.findByText(t.result.started(WORK_ORDER.workOrderNo))).toBeInTheDocument();
  });

  it('계획 시간이 교대 안이면 확인 창 없이 바로 시작한다', async () => {
    const rendered = renderScreen({
      shifts: [DAY, NIGHT],
      workOrders: [{ ...WORK_ORDER, ...DAY_PLAN, plannedShiftId: 41 }],
    });

    await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) });
    await enterWorkerNo(rendered.user, WORKER.workerNo);
    await rendered.user.click(
      screen.getByRole('button', { name: selectName(WORK_ORDER.workOrderNo) }),
    );
    const start = screen.getByRole('button', { name: t.actions.start });
    await waitFor(() => {
      expect(start).toBeEnabled();
    });
    await rendered.user.click(start);

    expect(await screen.findByText(t.result.started(WORK_ORDER.workOrderNo))).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: t.shiftWarning.title })).not.toBeInTheDocument();
  });

  it('교대를 정하지 않은 W/O 는 계획 시작 시각이 드는 교대를 보이고, 「시간 확인」은 붙이지 않는다', async () => {
    renderScreen({
      shifts: [DAY, NIGHT],
      workOrders: [
        /* 24시간 계획이라도 교대를 정하지 않았으면 견주지 않는다. */
        {
          ...WORK_ORDER,
          plannedStartAt: '2026-09-02T08:00:00+07:00',
          plannedEndAt: '2026-09-03T08:00:00+07:00',
        },
        {
          ...WORK_ORDER,
          workOrderId: 8102,
          workOrderNo: 'SYN-WO-0102',
          plannedStartAt: '2026-09-02T02:00:00+07:00',
        },
      ],
    });

    const day = await screen.findByRole('button', { name: selectName('SYN-WO-0101') });
    const night = screen.getByRole('button', { name: selectName('SYN-WO-0102') });
    expect(await within(day).findByText('주간')).toBeInTheDocument();
    expect(within(night).getByText('야간')).toHaveClass('is-night');
    expect(screen.queryByText(t.list.shiftMismatchBadge)).not.toBeInTheDocument();
  });

  it('교대를 못 읽으면 교대 칩을 두지 않는다', async () => {
    renderScreen({ workOrders: [{ ...WORK_ORDER, ...DAY_PLAN }] });

    await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) });
    expect(screen.queryByText('주간')).not.toBeInTheDocument();
  });
});
