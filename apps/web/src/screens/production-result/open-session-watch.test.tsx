import { act, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import { WORK_ORDER_WATCH_INTERVAL_MS } from '../../patterns/pop-work-order-watch';
import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { useOpenWorkSession } from './session';

const WORK_ORDER_ID = 9101;
const TERMINAL_ID = 10;
const session = {
  workSessionId: 7950,
  workOrderId: WORK_ORDER_ID,
  terminalId: TERMINAL_ID,
  startedAt: '2026-12-27T08:00:00+07:00',
  statusCode: 'RUNNING',
};

const Probe = () => {
  const open = useOpenWorkSession(WORK_ORDER_ID, TERMINAL_ID);
  return <output aria-label="session">{open.session?.workSessionId ?? 'none'}</output>;
};

afterEach(() => {
  vi.useRealTimers();
});

it('열린 세션이 없는 동안은 세션 목록을 다시 묻지 않고, 다른 화면이 작업을 시작하면 그때 읽는다', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  let started = false;
  let lists = 0;
  renderWithProviders(<Probe />, {
    fetch: createStubFetch([
      {
        match: (request) => new URL(request.url).pathname === '/production/work-sessions',
        respond: () => {
          lists += 1;
          const items = started ? [session] : [];
          return jsonResponse({ items, page: { page: 1, size: 100, total: items.length } });
        },
      },
      {
        match: (request) => new URL(request.url).pathname.endsWith('/watch'),
        respond: () =>
          jsonResponse({
            workOrderId: WORK_ORDER_ID,
            workOrderNo: 'SAMPLE-WO-0001',
            statusCode: 'IN_PROGRESS',
            versionNo: 1,
            openSessions: started ? [session] : [],
          }),
      },
    ]),
  });
  const nextWatch = () =>
    act(async () => {
      await vi.advanceTimersByTimeAsync(WORK_ORDER_WATCH_INTERVAL_MS);
    });
  await waitFor(() => expect(lists).toBe(1));

  await nextWatch();
  expect(lists).toBe(1);

  started = true;
  await nextWatch();
  await waitFor(() => expect(screen.getByLabelText('session').textContent).toBe('7950'));
});
