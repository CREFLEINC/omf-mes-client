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
  const DAY_PLAN = {
    plannedStartAt: '2026-09-02T09:00:00+07:00',
    plannedEndAt: '2026-09-02T17:00:00+07:00',
  };

  it('계획 시간이 교대 시간 밖이면 카드에 「시간 확인」, [작업 시작]을 누르면 확인 창이 뜨고 — [닫기]는 시작하지 않는다', async () => {
    const rendered = renderScreen({
      shifts: [DAY, NIGHT],
      workOrders: [{ ...WORK_ORDER, ...DAY_PLAN, plannedShiftId: 42 }],
    });

    const card = await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) });
    expect(await within(card).findByText(t.list.shiftMismatchBadge)).toBeInTheDocument();

    await enterWorkerNo(rendered.user, WORKER.workerNo);
    await rendered.user.click(card);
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
});
