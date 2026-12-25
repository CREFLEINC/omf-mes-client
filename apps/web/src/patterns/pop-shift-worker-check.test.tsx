import { messages } from '@omf-mes/i18n';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../test/api-harness';
import { PopIdentityProvider, UNKNOWN_POP_IDENTITY } from './pop-identity';
import { PopShiftWorkerCheck } from './pop-shift-worker-check';
import { setWorkerSession, type WorkerSession } from './worker-session';

const t = messages.popChrome.shiftCheck;

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

const pad = (value: number): string => String(value).padStart(2, '0');
const clockText = (at: Date): string =>
  `${pad(at.getHours())}:${pad(at.getMinutes())}:${pad(at.getSeconds())}`;

const shift = (shiftId: number, startTime: string, isActive = true) => ({
  shiftId,
  plantId: 10,
  shiftCode: `S${String(shiftId)}`,
  shiftName: `교대 ${String(shiftId)}`,
  startTime,
  endTime: '00:00:00',
  crossesMidnight: false,
  isActive,
});

const session = (confirmedAtMs?: number): WorkerSession =>
  ({
    worker: { workerId: 1, workerNo: '900028', workerName: '김작업' },
    assignedAt: '2026. 12. 10. 07:50',
    isOtherPlant: false,
    confirmedAtMs,
  }) as WorkerSession;

const setup = (
  shifts: unknown[] | 'unauthorized',
  terminalId: number | null = 7,
  warehouseId: number | null = null,
) => {
  const onChangeWorker = vi.fn();
  const requests: string[] = [];

  renderWithProviders(
    <PopIdentityProvider
      value={{ ...UNKNOWN_POP_IDENTITY, terminalId, warehouseId, workerNo: '900028' }}
    >
      <button type="button">뒤 화면 단추</button>
      <PopShiftWorkerCheck onChangeWorker={onChangeWorker} />
    </PopIdentityProvider>,
    {
      fetch: createStubFetch([
        {
          match: (request) => new URL(request.url).pathname === '/mdm/shifts',
          respond: (request) => {
            requests.push(request.url);
            return shifts === 'unauthorized'
              ? jsonResponse(
                  { errors: [{ scope: 'screen', code: 'UNAUTHORIZED', message: '' }] },
                  { status: 401 },
                )
              : jsonResponse({
                  items: shifts,
                  page: { page: 1, size: 50, total: shifts.length },
                });
          },
        },
      ]),
    },
  );

  return { onChangeWorker, requests };
};

afterEach(() => {
  setWorkerSession(null);
});

describe('PopShiftWorkerCheck — 교대 뒤 작업자 확인', () => {
  it('사번을 교대 시각보다 먼저 넣었으면 묻는다', async () => {
    const start = new Date(Date.now() - 5 * MINUTE);
    setWorkerSession(session(Date.now() - 2 * HOUR));
    setup([shift(1, clockText(start))]);

    const dialog = await screen.findByRole('dialog', { name: t.title });
    expect(dialog).toHaveTextContent(
      t.body(
        `${pad(start.getHours())}:${pad(start.getMinutes())}`,
        messages.popChrome.header.workerLabel('900028', '김작업'),
      ),
    );
    expect(screen.getByRole('button', { name: t.keep })).toHaveClass('primary');
  });

  it('[계속 작업]을 누르면 닫히고, 같은 교대 안에서는 다시 묻지 않는다', async () => {
    const user = userEvent.setup();
    const before = Date.now();
    setWorkerSession(session(before - 2 * HOUR));
    const { onChangeWorker } = setup([shift(1, clockText(new Date(before - 5 * MINUTE)))]);

    await user.click(await screen.findByRole('button', { name: t.keep }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(onChangeWorker).not.toHaveBeenCalled();
    const stored = JSON.parse(
      window.sessionStorage.getItem('omf.pop.workerSession') ?? 'null',
    ) as WorkerSession;
    expect(stored.worker.workerNo).toBe('900028');
    expect(stored.confirmedAtMs).toBeGreaterThanOrEqual(before);
  });

  it('[작업자 변경]은 부르는 쪽에 넘긴다', async () => {
    const user = userEvent.setup();
    setWorkerSession(session(Date.now() - 2 * HOUR));
    const { onChangeWorker } = setup([shift(1, clockText(new Date(Date.now() - 5 * MINUTE)))]);

    await user.click(await screen.findByRole('button', { name: t.change }));

    expect(onChangeWorker).toHaveBeenCalledTimes(1);
  });

  it('사번을 교대 시각 뒤에 넣었으면 묻지 않는다', async () => {
    setWorkerSession(session(Date.now() - MINUTE));
    const { requests } = setup([shift(1, clockText(new Date(Date.now() - 5 * MINUTE)))]);

    await waitFor(() => expect(requests).toHaveLength(1));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('쓰지 않는 교대의 시각으로는 묻지 않는다', async () => {
    setWorkerSession(session(Date.now() - 2 * HOUR));
    const { requests } = setup([
      shift(1, clockText(new Date(Date.now() - 3 * HOUR))),
      shift(2, clockText(new Date(Date.now() - 5 * MINUTE)), false),
    ]);

    await waitFor(() => expect(requests).toHaveLength(1));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('교대를 읽지 못하면(401) 묻지 않는다 — 종전 그대로다', async () => {
    setWorkerSession(session(Date.now() - 2 * HOUR));
    const { requests } = setup('unauthorized');

    await waitFor(() => expect(requests).toHaveLength(1));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('창고 단말은 교대가 지나도 묻지 않고 교대를 읽지 않는다', async () => {
    setWorkerSession(session(Date.now() - 2 * HOUR));
    const { requests } = setup([shift(1, clockText(new Date(Date.now() - 5 * MINUTE)))], 7, 32);

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(requests).toHaveLength(0);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('사번이 없거나 단말을 모르면 교대를 읽지 않는다', async () => {
    const noWorker = setup([shift(1, '00:00:00')]);
    await Promise.resolve();
    expect(noWorker.requests).toHaveLength(0);

    setWorkerSession(session(Date.now() - 2 * HOUR));
    const noTerminal = setup([shift(1, '00:00:00')], null);
    await Promise.resolve();
    expect(noTerminal.requests).toHaveLength(0);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
