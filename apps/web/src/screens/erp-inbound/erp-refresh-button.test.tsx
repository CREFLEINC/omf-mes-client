import { useQuery } from '@tanstack/react-query';
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { jsonResponse, renderWithProviders, type StubFetch } from '../../test/api-harness';
import {
  ERP_REFRESH_NOTICE_MS,
  ERP_REFRESH_TIMEOUT_MS,
  ErpRefreshButton,
} from './erp-refresh-button';
import { syncTable } from './sync-table-fixtures';
import { SYNC_POLL_MS, type SyncTableStatus } from './sync-tables';

const STATUS_PATH = '/integration/erp-sync/tables';
const RUN_PATH = '/integration/erp-sync/tables/IF-ERP-PO-RECV:run';
const LIST_KEY = ['probe-list'] as const;

const BEFORE = syncTable({ interfaceCode: 'IF-ERP-PO-RECV', name: '구매발주' });
const REQUESTED = { ...BEFORE, requestedAt: '2026-10-20T08:00:00Z' };
const finished = (overrides: Partial<SyncTableStatus> = {}): SyncTableStatus => ({
  ...BEFORE,
  lastStartedAt: '2026-10-20T08:00:03Z',
  lastFinishedAt: '2026-10-20T08:00:05Z',
  ...overrides,
});

const createServer = (
  after: SyncTableStatus[],
  run: () => Response = () =>
    jsonResponse(
      { interfaceCode: 'IF-ERP-PO-RECV', requestedAt: '2026-10-20T08:00:00Z' },
      { status: 202 },
    ),
) => {
  const requests: string[] = [];
  let accepted = false;
  let cursor = 0;

  const fetch: StubFetch = async (request) => {
    const { pathname } = new URL(request.url);
    requests.push(`${request.method} ${pathname}`);

    if (request.method === 'GET' && pathname === STATUS_PATH) {
      if (!accepted) return jsonResponse({ enabled: true, items: [BEFORE] });
      const item = after[Math.min(cursor, after.length - 1)];
      cursor += 1;
      return jsonResponse({ enabled: true, items: [item] });
    }

    if (request.method === 'POST' && pathname === RUN_PATH) {
      const response = run();
      if (response.ok) accepted = true;
      return response;
    }

    throw new Error(`스텁에 없는 요청입니다: ${request.method} ${request.url}`);
  };

  return { fetch, requests };
};

const listReads = { count: 0 };
const ListProbe = () => {
  useQuery({
    queryKey: LIST_KEY,
    queryFn: () => {
      listReads.count += 1;
      return listReads.count;
    },
  });
  return null;
};

const renderButton = (fetch: StubFetch) => {
  listReads.count = 0;
  vi.useFakeTimers({ shouldAdvanceTime: true });
  renderWithProviders(
    <>
      <ListProbe />
      <ErpRefreshButton target="purchaseOrder" reloadKey={LIST_KEY} />
    </>,
    { fetch },
  );
  return userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
};

const pass = async (ms: number) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};

afterEach(() => {
  vi.useRealTimers();
});

describe('ErpRefreshButton', () => {
  it('누르면 그 자료의 받기를 걸고, 다 받을 때까지 기다린 뒤 목록을 다시 읽고 결과를 알린다', async () => {
    const { fetch, requests } = createServer([REQUESTED, finished({ lastAppliedCount: 4 })]);
    const user = renderButton(fetch);
    await screen.findByRole('button', { name: 'ERP 새로고침' });
    const readsBefore = listReads.count;

    await user.click(screen.getByRole('button', { name: 'ERP 새로고침' }));

    expect(requests).toContain(`POST ${RUN_PATH}`);
    expect(await screen.findByRole('button', { name: 'ERP 확인 중' })).toBeDisabled();
    expect(listReads.count).toBe(readsBefore);

    await pass(SYNC_POLL_MS * 2);

    expect(await screen.findByText('구매발주 4건을 반영했습니다.')).toBeInTheDocument();
    expect(listReads.count).toBe(readsBefore + 1);
    expect(screen.getByRole('button', { name: 'ERP 새로고침' })).toBeEnabled();
  });

  it('새로 반영한 것이 없으면 변경 사항이 없다고 알린다', async () => {
    const { fetch } = createServer([finished({ lastAppliedCount: 0 })]);
    const user = renderButton(fetch);

    await user.click(await screen.findByRole('button', { name: 'ERP 새로고침' }));
    await pass(SYNC_POLL_MS);

    expect(await screen.findByText('구매발주 변경 사항이 없습니다.')).toBeInTheDocument();
  });

  it('받기가 실패로 끝나면 실패를 알리고 목록은 다시 읽는다', async () => {
    const { fetch } = createServer([
      finished({ lastStatusCode: 'FAILED', lastErrorMessage: '연결 끊김' }),
    ]);
    const user = renderButton(fetch);
    await screen.findByRole('button', { name: 'ERP 새로고침' });
    const readsBefore = listReads.count;

    await user.click(screen.getByRole('button', { name: 'ERP 새로고침' }));
    await pass(SYNC_POLL_MS);

    expect(
      await screen.findByText('구매발주 가져오기에 실패했습니다. 잠시 후 다시 시도해 주세요.'),
    ).toBeInTheDocument();
    expect(listReads.count).toBe(readsBefore + 1);
  });

  it('받기 권한이 없으면(403) 기다리지 않고 목록만 다시 읽는다', async () => {
    const { fetch, requests } = createServer([REQUESTED], () =>
      jsonResponse({ code: 'FORBIDDEN', message: '권한 없음' }, { status: 403 }),
    );
    const user = renderButton(fetch);
    await screen.findByRole('button', { name: 'ERP 새로고침' });
    const readsBefore = listReads.count;

    await user.click(screen.getByRole('button', { name: 'ERP 새로고침' }));

    expect(
      await screen.findByText('ERP 새로고침 권한이 없어 목록만 다시 불러왔습니다.'),
    ).toBeInTheDocument();
    expect(listReads.count).toBe(readsBefore + 1);
    expect(requests.filter((request) => request === `GET ${STATUS_PATH}`)).toHaveLength(1);
  });

  it('오래 걸리면 받는 중이라고 한 번 알리고, 끝나면 결과를 알린다', async () => {
    const waiting = Array.from(
      { length: Math.ceil(ERP_REFRESH_NOTICE_MS / SYNC_POLL_MS) + 1 },
      () => REQUESTED,
    );
    const { fetch } = createServer([...waiting, finished({ lastAppliedCount: 2 })]);
    const user = renderButton(fetch);

    await user.click(await screen.findByRole('button', { name: 'ERP 새로고침' }));
    await pass(ERP_REFRESH_NOTICE_MS + SYNC_POLL_MS);
    expect(
      await screen.findByText('구매발주 가져오는 중입니다. 완료되면 다시 알려 드립니다.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ERP 확인 중' })).toBeDisabled();

    await pass(SYNC_POLL_MS * 2);
    expect(await screen.findByText('구매발주 2건을 반영했습니다.')).toBeInTheDocument();
    expect(
      screen.queryAllByText('구매발주 가져오는 중입니다. 완료되면 다시 알려 드립니다.').length,
    ).toBeLessThanOrEqual(1);
  });

  it('정해 둔 시간 안에 끝나지 않으면 목록만 다시 읽고 아직이라고 알린다', async () => {
    const { fetch } = createServer([REQUESTED]);
    const user = renderButton(fetch);

    await user.click(await screen.findByRole('button', { name: 'ERP 새로고침' }));
    await pass(ERP_REFRESH_TIMEOUT_MS + SYNC_POLL_MS);

    expect(
      await screen.findByText(
        '구매발주 가져오기가 아직 완료되지 않았습니다. 잠시 후 다시 새로고침해 주세요.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ERP 새로고침' })).toBeEnabled();
  });
});
