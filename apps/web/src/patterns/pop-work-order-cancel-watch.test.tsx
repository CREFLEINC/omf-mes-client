import { messages } from '@omf-mes/i18n';
import { useMutation } from '@tanstack/react-query';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useApiClient } from './api-context';
import {
  usePopWorkOrderCancelWatch,
  WORK_ORDER_WATCH_INTERVAL_MS,
} from './pop-work-order-cancel-watch';
import { POP_WORK_ENTRY_PATH } from './pop-screen-catalog';
import { PuToastHost } from './pop-uniform';
import { runRequest } from './request';
import { createStubFetch, jsonResponse, renderWithProviders } from '../test/api-harness';

const WORK_ORDER_ID = 9101;
const DETAIL_PATH = `/production/work-orders/${String(WORK_ORDER_ID)}`;
const INPUT_ROUTE = `/pop/material-input?workOrderId=${String(WORK_ORDER_ID)}`;
const CANCELLED_TEXT = messages.popChrome.workOrderCancelled('SAMPLE-WO-0001');

const workOrder = (statusCode: string) => ({
  workOrderId: WORK_ORDER_ID,
  workOrderNo: 'SAMPLE-WO-0001',
  statusCode,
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

const detailRequests = (requests: Request[]): number =>
  requests.filter(
    (request) => request.method === 'GET' && new URL(request.url).pathname === DETAIL_PATH,
  ).length;

const renderWatch = (
  workOrderId: number | null,
  statusOf: () => string,
  extra: Parameters<typeof createStubFetch>[0] = [],
) => {
  const requests: Request[] = [];
  const stub = createStubFetch([
    {
      match: (request) => request.method === 'GET' && new URL(request.url).pathname === DETAIL_PATH,
      respond: () => jsonResponse(workOrder(statusOf())),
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
  it('고른 작업지시가 이미 취소됐으면 알리고 작업지시 목록으로 돌아간다', async () => {
    renderWatch(WORK_ORDER_ID, () => 'CANCELLED');

    expect(await screen.findByText(CANCELLED_TEXT)).toBeTruthy();
    expect(screen.getByLabelText('where').textContent).toBe(POP_WORK_ENTRY_PATH);
  });

  it('진행 중이면 그대로 두고, 10초 뒤 다시 읽어 취소를 알아차린다', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let status = 'IN_PROGRESS';
    const { requests } = renderWatch(WORK_ORDER_ID, () => status);
    await waitFor(() => {
      expect(detailRequests(requests)).toBe(1);
    });
    expect(screen.getByLabelText('where').textContent).toBe('/pop/material-input');

    status = 'CANCELLED';
    await act(async () => {
      await vi.advanceTimersByTimeAsync(WORK_ORDER_WATCH_INTERVAL_MS);
    });

    expect(await screen.findByText(CANCELLED_TEXT)).toBeTruthy();
    expect(screen.getByLabelText('where').textContent).toBe(POP_WORK_ENTRY_PATH);
    expect(detailRequests(requests)).toBe(2);
  });

  it('서버가 작업지시 잠금(STATE_LOCKED · workOrderId)으로 거절하면 기다리지 않고 다시 읽는다', async () => {
    const user = userEvent.setup();
    let status = 'IN_PROGRESS';
    const { requests } = renderWatch(WORK_ORDER_ID, () => status, [
      {
        match: (request) =>
          request.method === 'POST' &&
          new URL(request.url).pathname === '/production/work-sessions',
        respond: () => {
          status = 'CANCELLED';
          return jsonResponse(LOCKED_BODY, { status: 400 });
        },
      },
    ]);
    await waitFor(() => {
      expect(detailRequests(requests)).toBe(1);
    });

    await user.click(screen.getByRole('button', { name: 'start' }));

    expect(await screen.findByText(CANCELLED_TEXT)).toBeTruthy();
    expect(screen.getByLabelText('where').textContent).toBe(POP_WORK_ENTRY_PATH);
  });

  it('작업지시를 고르지 않았으면 조회하지 않는다', async () => {
    const { requests } = renderWatch(null, () => 'CANCELLED');

    await act(async () => {
      await Promise.resolve();
    });

    expect(detailRequests(requests)).toBe(0);
    expect(screen.getByLabelText('where').textContent).toBe('/pop/material-input');
  });
});
