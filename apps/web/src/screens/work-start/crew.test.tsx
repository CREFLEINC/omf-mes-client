import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { setWorkerSession } from '../../patterns/worker-session';
import { TERMINAL_ID, WORKER, WORK_ORDER, renderScreen } from './screen-harness';

const t = messages.workStart;
const c = t.coWorkers;

const SUB_A = { ...WORKER, workerId: 2102, workerNo: '3392', workerName: '합성 부작업자 A' };
const SUB_B = { ...WORKER, workerId: 2103, workerNo: '3393', workerName: '합성 부작업자 B' };
const SUB_C = { ...WORKER, workerId: 2104, workerNo: '3394', workerName: '합성 부작업자 C' };
const OTHER_PLANT = { ...WORKER, workerId: 2109, workerNo: '3399', plantId: 99 };
const WORKERS = [WORKER, SUB_A, SUB_B, SUB_C, OTHER_PLANT];

const OPEN_SESSION = {
  workSessionId: 9801,
  workOrderId: WORK_ORDER.workOrderId,
  sessionNo: 1,
  terminalId: TERMINAL_ID,
  startedAt: '2026-09-02T08:10:00+09:00',
  statusCode: 'SYN_RUNNING',
};
const sessionMember = (
  workSessionWorkerId: number,
  worker: typeof WORKER,
  workerRoleCode: string,
) => ({
  workSessionWorkerId,
  workerId: worker.workerId,
  workerNo: worker.workerNo,
  workerName: worker.workerName,
  workerRoleCode,
  joinedAt: '2026-09-02T08:10:00+09:00',
  participatedMinutes: 30,
});

const crewPanel = () => screen.getByRole('group', { name: c.title });
const nameOf = (worker: typeof WORKER) => c.name(worker.workerName, worker.workerNo);

const addByKeypad = async (user: ReturnType<typeof renderScreen>['user'], workerNo: string) => {
  await user.click(within(crewPanel()).getByRole('button', { name: c.add }));
  const dialog = await screen.findByRole('dialog', { name: c.dialogTitle });
  for (const digit of workerNo) {
    await user.click(within(dialog).getByRole('button', { name: digit }));
  }
  await user.click(within(dialog).getByRole('button', { name: c.confirm }));
};

const pick = async (user: ReturnType<typeof renderScreen>['user']) => {
  await user.click(
    await screen.findByRole('button', { name: t.list.select(WORK_ORDER.workOrderNo) }),
  );
};

beforeEach(() => {
  setWorkerSession({
    worker: WORKER,
    assignedAt: '2026-09-02 09:00',
    isOtherPlant: false,
  } as never);
});

afterEach(() => {
  vi.restoreAllMocks();
  setWorkerSession(null);
});

describe('P-02-01 작업자 — 시작 전', () => {
  it('부를 더하고 빼며, 시작하면 부만 workerIds 로 보낸다', async () => {
    const { user, recorded } = renderScreen({ workers: WORKERS });
    await screen.findByRole('group', { name: c.title });

    await addByKeypad(user, SUB_A.workerNo);
    await addByKeypad(user, SUB_B.workerNo);
    expect(within(crewPanel()).getByText(nameOf(SUB_A))).toBeInTheDocument();
    expect(within(crewPanel()).getByText(c.count(3, 4))).toBeInTheDocument();

    await user.click(within(crewPanel()).getByRole('button', { name: c.remove(nameOf(SUB_B)) }));
    expect(within(crewPanel()).queryByText(nameOf(SUB_B))).toBeNull();

    await pick(user);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: t.actions.start })).toBeEnabled(),
    );
    await user.click(screen.getByRole('button', { name: t.actions.start }));

    await waitFor(() =>
      expect(
        recorded.bodies.filter((sent) => sent.url === '/production/work-sessions'),
      ).toHaveLength(1),
    );
    const body = recorded.bodies.find((sent) => sent.url === '/production/work-sessions')?.body;
    expect(body).toEqual(expect.objectContaining({ workerIds: [SUB_A.workerId] }));
  });

  it('부가 없으면 workerIds 를 싣지 않는다', async () => {
    const { user, recorded } = renderScreen({ workers: WORKERS });

    await pick(user);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: t.actions.start })).toBeEnabled(),
    );
    await user.click(screen.getByRole('button', { name: t.actions.start }));

    await waitFor(() =>
      expect(recorded.bodies.some((sent) => sent.url === '/production/work-sessions')).toBe(true),
    );
    const body = recorded.bodies.find((sent) => sent.url === '/production/work-sessions')?.body;
    expect(body).not.toHaveProperty('workerIds');
  });
});

describe('P-02-01 작업자 — 진행 중인 세션', () => {
  const sessionCrew = [sessionMember(8701, WORKER, 'MAIN'), sessionMember(8702, SUB_A, 'OPERATOR')];

  it('지금 참여자를 보이고, 더하면 바로 참여 요청을 보낸다', async () => {
    const { user, recorded } = renderScreen({
      workers: WORKERS,
      openSessions: [OPEN_SESSION],
      sessionWorkers: sessionCrew,
    });

    await pick(user);
    expect(await within(crewPanel()).findByText(nameOf(SUB_A))).toBeInTheDocument();
    expect(within(crewPanel()).getByText(c.count(2, 4))).toBeInTheDocument();
    expect(
      within(crewPanel()).getByRole('button', { name: c.remove(nameOf(SUB_A)) }),
    ).toBeInTheDocument();
    expect(
      within(crewPanel()).queryByRole('button', { name: c.remove(nameOf(WORKER)) }),
    ).toBeNull();

    await addByKeypad(user, SUB_B.workerNo);

    expect(await within(crewPanel()).findByText(nameOf(SUB_B))).toBeInTheDocument();
    const join = recorded.bodies.find(
      (sent) =>
        sent.url === `/production/work-sessions/${String(OPEN_SESSION.workSessionId)}/workers`,
    );
    expect(join?.body).toEqual(expect.objectContaining({ workerId: SUB_B.workerId }));
    expect(join?.headers['x-worker-no']).toBe(WORKER.workerNo);
  });

  it('빼면 바로 이탈 요청을 보낸다', async () => {
    const { user, recorded } = renderScreen({
      workers: WORKERS,
      openSessions: [OPEN_SESSION],
      sessionWorkers: sessionCrew,
    });

    await pick(user);
    await user.click(
      await within(crewPanel()).findByRole('button', { name: c.remove(nameOf(SUB_A)) }),
    );

    await waitFor(() => expect(within(crewPanel()).queryByText(nameOf(SUB_A))).toBeNull());
    const leave = recorded.bodies.find((sent) => decodeURIComponent(sent.url).endsWith(':leave'));
    expect(decodeURIComponent(leave?.url ?? '')).toBe(
      `/production/work-sessions/${String(OPEN_SESSION.workSessionId)}/workers/8702:leave`,
    );
    expect(leave?.body).toEqual({ leftAt: expect.any(String) });
    expect(leave?.headers['x-worker-no']).toBe(WORKER.workerNo);
  });
});
