import { messages } from '@omf-mes/i18n';
import { useMutation } from '@tanstack/react-query';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useApiClient } from './api-context';
import { usePopWorkOrder } from './pop-process-gate';
import { usePopWorkOrderCancelWatch } from './pop-work-order-cancel-watch';
import { POP_WORK_ENTRY_PATH } from './pop-screen-catalog';
import { PuToastHost } from './pop-uniform';
import { WORK_ORDER_WATCH_INTERVAL_MS } from './pop-work-order-watch';
import { runRequest } from './request';
import { createStubFetch, jsonResponse, renderWithProviders } from '../test/api-harness';

const WORK_ORDER_ID = 9101;
const DETAIL_PATH = `/production/work-orders/${String(WORK_ORDER_ID)}`;
const WATCH_PATH = `${DETAIL_PATH}/watch`;
const INPUT_ROUTE = `/pop/material-input?workOrderId=${String(WORK_ORDER_ID)}`;
const CANCELLED_TEXT = messages.popChrome.workOrderCancelled('SAMPLE-WO-0001');

const watched = (statusCode: string, versionNo = 1) => ({
  workOrderId: WORK_ORDER_ID,
  workOrderNo: 'SAMPLE-WO-0001',
  statusCode,
  versionNo,
  openSessions: [],
});

const LOCKED_BODY = {
  errors: [
    {
      scope: 'field',
      field: 'workOrderId',
      code: 'STATE_LOCKED',
      message: '취소된 W/O 입니다. W/O 목록을 새로 고쳐 확인하세요.',
    },
  ],
};

const TERMINAL_DENIED_BODY = {
  errors: [
    {
      scope: 'screen',
      code: 'PERMISSION_DENIED',
      message: '이 W/O 는 취소됐습니다 — W/O 목록을 새로 고쳐 확인하세요.',
    },
  ],
};

const startPost = (respond: () => Response) => ({
  match: (request: Request) =>
    request.method === 'POST' && new URL(request.url).pathname === '/production/work-sessions',
  respond,
});

const Where = () => {
  const location = useLocation();
  return <output aria-label="where">{location.pathname}</output>;
};

const Watch = ({ workOrderId }: { workOrderId: number | null }) => {
  usePopWorkOrderCancelWatch(workOrderId);
  const { client } = useApiClient();
  const start = useMutation({
    mutationFn: () =>
      runRequest(() =>
        client.POST('/production/work-sessions', {
          body: {} as never,
          params: { header: {} as never },
        }),
      ),
  });

  return (
    <>
      <Where />
      <button type="button" onClick={() => start.mutate()}>
        start
      </button>
      <PuToastHost />
    </>
  );
};

const requestsOf = (requests: Request[], path: string): number =>
  requests.filter((request) => request.method === 'GET' && new URL(request.url).pathname === path)
    .length;
const watchRequests = (requests: Request[]): number => requestsOf(requests, WATCH_PATH);

const renderWatch = (
  workOrderId: number | null,
  statusOf: () => string,
  extra: Parameters<typeof createStubFetch>[0] = [],
) => {
  const requests: Request[] = [];
  const stub = createStubFetch([
    {
      match: (request) => request.method === 'GET' && new URL(request.url).pathname === WATCH_PATH,
      respond: () => jsonResponse(watched(statusOf())),
    },
    ...extra,
  ]);
  const view = renderWithProviders(<Watch workOrderId={workOrderId} />, {
    route: INPUT_ROUTE,
    fetch: async (request) => {
      requests.push(request);
      return stub(request);
    },
  });

  return { ...view, requests };
};

afterEach(() => {
  vi.useRealTimers();
});

describe('usePopWorkOrderCancelWatch', () => {
  it('진행 중이면 그대로 두고, 10초 뒤 다시 읽어 취소를 알아차린다', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let status = 'IN_PROGRESS';
    const { requests } = renderWatch(WORK_ORDER_ID, () => status);
    await waitFor(() => {
      expect(watchRequests(requests)).toBe(1);
    });
    expect(screen.getByLabelText('where').textContent).toBe('/pop/material-input');

    status = 'CANCELLED';
    await act(async () => {
      await vi.advanceTimersByTimeAsync(WORK_ORDER_WATCH_INTERVAL_MS);
    });

    expect(await screen.findByText(CANCELLED_TEXT)).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByLabelText('where').textContent).toBe(POP_WORK_ENTRY_PATH);
    });
    expect(watchRequests(requests)).toBe(2);
  });

  it.each([
    ['작업지시 잠금(400 STATE_LOCKED · workOrderId)', LOCKED_BODY, 400],
    ['단말 범위 밖(401 PERMISSION_DENIED)', TERMINAL_DENIED_BODY, 401],
  ])('서버가 %s 으로 거절하면 기다리지 않고 다시 읽는다', async (_label, body, status) => {
    const user = userEvent.setup();
    let workOrderStatus = 'IN_PROGRESS';
    const { requests } = renderWatch(WORK_ORDER_ID, () => workOrderStatus, [
      startPost(() => {
        workOrderStatus = 'CANCELLED';
        return jsonResponse(body, { status });
      }),
    ]);
    await waitFor(() => {
      expect(watchRequests(requests)).toBe(1);
    });

    await user.click(screen.getByRole('button', { name: 'start' }));

    expect(await screen.findByText(CANCELLED_TEXT)).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByLabelText('where').textContent).toBe(POP_WORK_ENTRY_PATH);
    });
  });

  it('401 거절 뒤 다시 읽은 작업지시가 취소가 아니면 그대로 둔다', async () => {
    const user = userEvent.setup();
    const { requests } = renderWatch(WORK_ORDER_ID, () => 'IN_PROGRESS', [
      startPost(() => jsonResponse(TERMINAL_DENIED_BODY, { status: 401 })),
    ]);
    await waitFor(() => {
      expect(watchRequests(requests)).toBe(1);
    });

    await user.click(screen.getByRole('button', { name: 'start' }));

    await waitFor(() => {
      expect(watchRequests(requests)).toBe(2);
    });
    expect(screen.queryByText(CANCELLED_TEXT)).toBeNull();
    expect(screen.getByLabelText('where').textContent).toBe('/pop/material-input');
  });

  it('작업지시를 고르지 않았으면 조회하지 않는다', async () => {
    const { requests } = renderWatch(null, () => 'CANCELLED');

    await act(async () => {
      await Promise.resolve();
    });

    expect(watchRequests(requests)).toBe(0);
    expect(screen.getByLabelText('where').textContent).toBe('/pop/material-input');
  });

  describe('작업지시 상세는 바뀌었을 때만 다시 읽는다', () => {
    const Screen = () => {
      usePopWorkOrderCancelWatch(WORK_ORDER_ID);
      const detail = usePopWorkOrder(WORK_ORDER_ID);
      return <output aria-label="mold">{detail.data?.plannedMoldId ?? ''}</output>;
    };
    const renderScreen = (watch: () => Response) => {
      const requests: Request[] = [];
      let moldId = 1;
      const stub = createStubFetch([
        { match: (request) => new URL(request.url).pathname === WATCH_PATH, respond: watch },
        {
          match: (request) => new URL(request.url).pathname === DETAIL_PATH,
          respond: () => jsonResponse({ workOrderId: WORK_ORDER_ID, plannedMoldId: moldId++ }),
        },
      ]);
      renderWithProviders(<Screen />, {
        route: INPUT_ROUTE,
        fetch: async (request) => {
          requests.push(request);
          return stub(request);
        },
      });
      return requests;
    };
    const nextWatch = () =>
      act(async () => {
        await vi.advanceTimersByTimeAsync(WORK_ORDER_WATCH_INTERVAL_MS);
      });

    it('그대로면 상세를 다시 묻지 않고, 관리웹이 계획을 고치면 다시 읽는다', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      let versionNo = 1;
      const requests = renderScreen(() => jsonResponse(watched('IN_PROGRESS', versionNo)));
      await waitFor(() => expect(screen.getByLabelText('mold').textContent).toBe('1'));

      await nextWatch();
      expect(watchRequests(requests)).toBe(2);
      expect(requestsOf(requests, DETAIL_PATH)).toBe(1);

      versionNo = 2;
      await nextWatch();
      await waitFor(() => expect(screen.getByLabelText('mold').textContent).toBe('2'));
    });

    it('마감돼 못 읽게 되면 상세를 다시 읽어 까닭을 받는다', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      let closed = false;
      const requests = renderScreen(() =>
        closed
          ? jsonResponse(TERMINAL_DENIED_BODY, { status: 401 })
          : jsonResponse(watched('IN_PROGRESS')),
      );
      await waitFor(() => expect(requestsOf(requests, DETAIL_PATH)).toBe(1));
      await waitFor(() => expect(watchRequests(requests)).toBe(1));

      closed = true;
      await nextWatch();
      await waitFor(() => expect(requestsOf(requests, DETAIL_PATH)).toBe(2));
    });
  });
});
