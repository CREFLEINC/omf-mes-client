import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { CancelStartButton } from './cancel-start-button';
import { IDENTITY, TERMINAL_ID, WORKER, WORK_ORDER, renderScreen } from './screen-harness';

const t = messages.workStart;

const OPEN_SESSION = {
  workSessionId: 9801,
  workOrderId: WORK_ORDER.workOrderId,
  sessionNo: 1,
  terminalId: TERMINAL_ID,
  startedAt: '2026-09-02T08:10:00+09:00',
  statusCode: 'RUNNING',
};

const renderStep = (options: Parameters<typeof renderScreen>[0] = {}) => {
  const onCancelled = vi.fn();
  const rendered = renderScreen({
    identity: { ...IDENTITY, workerNo: WORKER.workerNo },
    element: (
      <CancelStartButton
        workOrderId={WORK_ORDER.workOrderId}
        workOrderNo={WORK_ORDER.workOrderNo}
        onCancelled={onCancelled}
      />
    ),
    ...options,
  });

  return { ...rendered, onCancelled };
};

describe('자재 투입 아래 줄 [작업 시작 취소](omf-all-around#484)', () => {
  it('이 단말이 연 첫 작업이면 서고, 확인하면 취소한 뒤 작업지시 선택으로 돌려보낸다', async () => {
    const rendered = renderStep({ openSessions: [OPEN_SESSION] });

    await rendered.user.click(await screen.findByRole('button', { name: t.actions.cancelStart }));
    const dialog = await screen.findByRole('dialog', { name: t.cancelStart.title });
    await rendered.user.click(within(dialog).getByRole('button', { name: t.cancelStart.confirm }));

    await waitFor(() => {
      expect(rendered.onCancelled).toHaveBeenCalledTimes(1);
    });
    expect(
      await screen.findByText(t.result.startCancelled(WORK_ORDER.workOrderNo)),
    ).toBeInTheDocument();
    const call = rendered.recorded.bodies.find((body) => body.url.endsWith(':cancel-start'));
    expect(call?.url).toBe('/production/work-sessions/9801:cancel-start');
    expect(call?.headers['X-Worker-No'] ?? call?.headers['x-worker-no']).toBe(WORKER.workerNo);
  });

  it('서버가 거절하면 창 안에 까닭을 보이고 돌려보내지 않는다', async () => {
    const reason = '이미 실적·자재 투입·불량 등 기록이 있어 시작을 취소할 수 없습니다.';
    const rendered = renderStep({ openSessions: [OPEN_SESSION], cancelStartLockedMessage: reason });

    await rendered.user.click(await screen.findByRole('button', { name: t.actions.cancelStart }));
    const dialog = await screen.findByRole('dialog', { name: t.cancelStart.title });
    await rendered.user.click(within(dialog).getByRole('button', { name: t.cancelStart.confirm }));

    expect(await within(dialog).findByText(reason, { exact: false })).toBeInTheDocument();
    expect(rendered.onCancelled).not.toHaveBeenCalled();
  });

  it.each([
    ['다른 단말이 연 작업', { ...OPEN_SESSION, terminalId: TERMINAL_ID + 1 }],
    ['두 번째 이후 작업', { ...OPEN_SESSION, sessionNo: 2 }],
    ['일시정지 중인 작업', { ...OPEN_SESSION, statusCode: 'PAUSED' }],
  ])('%s이면 단추를 두지 않는다', async (_name, session) => {
    const rendered = renderStep({ openSessions: [session] });

    await waitFor(() => {
      expect(
        rendered.recorded.urls.some((url) => url.startsWith('/production/work-sessions')),
      ).toBe(true);
    });
    expect(screen.queryByRole('button', { name: t.actions.cancelStart })).not.toBeInTheDocument();
  });
});
