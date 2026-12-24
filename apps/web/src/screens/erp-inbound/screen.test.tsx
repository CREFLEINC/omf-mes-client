import { messages } from '@omf-mes/i18n';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { jsonResponse, renderWithProviders, type StubFetch } from '../../test/api-harness';
import { syncTable } from './sync-table-fixtures';
import { ErpInboundScreen } from './screen';
import { SYNC_POLL_MS, type SyncTableStatus, type SyncTablesResult } from './sync-tables';

const STATUS_PATH = '/integration/erp-sync/tables';
const RUN_PATH = '/integration/erp-sync/tables/IF-ERP-ITEM-RECV:run';

const ITEM = syncTable();
const BOM = syncTable({
  interfaceCode: 'IF-ERP-BOM-RECV',
  name: 'BOM',
  lastStatusCode: 'FAILED',
  lastErrorMessage: '모품목을 찾지 못했습니다',
});

interface Recorded {
  method: string;
  pathname: string;
}

const createServer = (
  states: SyncTablesResult[],
  run: () => Response = () =>
    jsonResponse(
      { interfaceCode: 'IF-ERP-ITEM-RECV', requestedAt: '2026-10-20T08:00:00Z' },
      { status: 202 },
    ),
): { fetch: StubFetch; requests: Recorded[] } => {
  const requests: Recorded[] = [];
  let accepted = false;
  let cursor = 0;

  const fetch: StubFetch = async (request) => {
    const { pathname } = new URL(request.url);
    requests.push({ method: request.method, pathname });

    if (request.method === 'GET' && pathname === STATUS_PATH) {
      const body = states[Math.min(cursor, states.length - 1)];
      if (accepted) cursor += 1;
      return jsonResponse(body);
    }

    if (request.method === 'POST' && pathname === RUN_PATH) {
      const response = run();
      if (response.ok) {
        accepted = true;
        cursor = 1;
      }
      return response;
    }

    throw new Error(`스텁에 없는 요청입니다: ${request.method} ${request.url}`);
  };

  return { fetch, requests };
};

const result = (items: SyncTableStatus[], enabled = true): SyncTablesResult => ({ enabled, items });

const list = () => within(screen.getByRole('region', { name: 'ERP 수신 목록' }));

afterEach(() => {
  vi.useRealTimers();
});

describe('ErpInboundScreen — 표시', () => {
  it('목록은 표마다 한 줄 — 수신 항목 · 구분 · 상태(칩만) · 일시 · 건수를 낸다(#358)', async () => {
    const { fetch } = createServer([result([ITEM, BOM])]);
    renderWithProviders(<ErpInboundScreen />, { fetch });

    expect(await list().findByText('품목')).toBeInTheDocument();
    const headers = list()
      .getAllByRole('columnheader')
      .map((cell) => cell.textContent?.replace('drag_indicator', ''));
    expect(headers).toEqual([
      '수신 항목',
      '구분',
      '상태',
      '최근 수신 일시',
      '다음 수신 예정 일시',
      '수신',
      '반영',
      '실패',
      '보류',
      '오류 내용',
      '즉시 수신',
    ]);
    expect(screen.queryByText(/12시간/)).toBeNull();

    const itemRow = list().getByRole('row', { name: /^품목/ });
    expect(within(itemRow).getByText('2026-10-20 14:00')).toBeInTheDocument();
    expect(within(itemRow).getByText(messages.erpInbound.state.succeeded)).toBeInTheDocument();

    const bomRow = list().getByRole('row', { name: /^BOM/ });
    expect(within(bomRow).getByText(messages.erpInbound.state.failed)).toBeInTheDocument();
    expect(within(bomRow).getByText('모품목을 찾지 못했습니다')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: '받는 표 상세' })).toBeNull();
  });
});

describe('ErpInboundScreen — 지금 읽기', () => {
  it('누르면 그 표의 경로로 요청하고, 다 읽을 때까지 다시 읽은 뒤 결과를 알린다', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const requested = syncTable({ requestedAt: '2026-10-20T08:00:00Z' });
    const running = syncTable({
      requestedAt: '2026-10-20T08:00:00Z',
      running: true,
      lastStartedAt: '2026-10-20T08:00:03Z',
    });
    const finished = syncTable({
      lastStartedAt: '2026-10-20T08:00:03Z',
      lastFinishedAt: '2026-10-20T08:00:05Z',
      lastAppliedCount: 4,
    });
    const { fetch, requests } = createServer([
      result([ITEM]),
      result([requested]),
      result([running]),
      result([finished]),
    ]);
    renderWithProviders(<ErpInboundScreen />, { fetch });
    const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
    await user.click(await list().findByRole('button', { name: '품목 즉시 수신' }));

    expect(requests).toContainEqual({ method: 'POST', pathname: RUN_PATH });
    expect(await list().findByText(messages.erpInbound.state.requested)).toBeInTheDocument();
    expect(list().getByRole('button', { name: '품목 즉시 수신' })).toBeDisabled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(SYNC_POLL_MS);
    });
    expect(await list().findByText('수신 중')).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(SYNC_POLL_MS);
    });
    expect(
      await screen.findByText('품목 수신을 완료했습니다. 4건을 반영했습니다.'),
    ).toBeInTheDocument();
    expect(list().getByText(messages.erpInbound.state.succeeded)).toBeInTheDocument();
    expect(list().getByRole('button', { name: '품목 즉시 수신' })).toBeEnabled();

    const reads = requests.filter((request) => request.method === 'GET').length;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(SYNC_POLL_MS * 3);
    });
    expect(requests.filter((request) => request.method === 'GET')).toHaveLength(reads);
  });

  it('바쁜 표가 없으면 목록을 다시 읽지 않는다', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { fetch, requests } = createServer([result([ITEM, BOM])]);
    renderWithProviders(<ErpInboundScreen />, { fetch });
    await list().findByText('품목');

    await act(async () => {
      await vi.advanceTimersByTimeAsync(SYNC_POLL_MS * 3);
    });

    expect(requests).toHaveLength(1);
  });

  it('들어왔을 때 이미 도는 표가 있으면 그것을 따라 다시 읽는다', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { fetch, requests } = createServer([result([syncTable({ running: true })])]);
    renderWithProviders(<ErpInboundScreen />, { fetch });
    await list().findByText('수신 중');

    await act(async () => {
      await vi.advanceTimersByTimeAsync(SYNC_POLL_MS);
    });

    await waitFor(() => {
      expect(requests.length).toBeGreaterThan(1);
    });
  });
});
