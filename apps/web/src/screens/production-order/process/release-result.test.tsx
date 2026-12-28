import { createApiClient } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import { ApiClientProvider } from '../../../patterns/api-context';
import { jsonResponse } from '../../../test/api-harness';
import { ReadinessBanner } from './release-result';
import type { ReadinessNotice, ReadinessRow } from './release-step';

vi.mock('../../../patterns/item-text');

const tr = messages.erpWorkOrderFlow.process.release.productionWarehouse.readiness;

const row = (overrides: Partial<ReadinessRow> = {}): ReadinessRow => ({
  key: '1-toReplenish-1',
  workOrderNo: 'SYN-WO-1',
  kind: 'toReplenish',
  itemCode: 'SYN-IT-1',
  itemName: '합성 자재',
  qty: 20,
  uomCode: 'KG',
  readyByDate: '2026-12-14',
  readyByPassed: false,
  ...overrides,
});

const requestFor = (id: number, workOrderId: number, statusCode = 'REGISTERED') => ({
  materialIssueRequestId: id,
  issueRequestNo: `SYN-MIR-${String(id)}`,
  statusCode,
  demandWorkOrders: [{ workOrderId, workOrderNo: `SYN-WO-${String(workOrderId)}` }],
});

const renderBanner = (notice: ReadinessNotice, requests: unknown[] | 'fail' = []) => {
  const urls: URL[] = [];
  const client = createApiClient({
    baseUrl: 'http://api.test',
    fetch: async (request: Request) => {
      urls.push(new URL(request.url));
      return requests === 'fail'
        ? jsonResponse({}, { status: 500 })
        : jsonResponse({ items: requests, page: { page: 1, size: 200, total: requests.length } });
    },
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ApiClientProvider client={client}>
        <MemoryRouter>
          <ReadinessBanner notice={notice} plantId={1} />
        </MemoryRouter>
      </ApiClientProvider>
    </QueryClientProvider>,
  );
  return urls;
};

const shortNotice = (shortWorkOrderIds: number[]): ReadinessNotice => ({
  counts: { toReplenish: 1, unavailable: 0, semiFinishedPending: 0 },
  passedWorkOrders: 0,
  releasedWorkOrderIds: shortWorkOrderIds,
  shortWorkOrderIds,
  rows: [row()],
});

describe('배포 결과 — 자재 준비 안내', () => {
  it('자재 창고에도 없거나 준비 기한이 지났으면 부족 있는 출고 요청으로 가는 링크를 둔다', async () => {
    const user = userEvent.setup();
    renderBanner({
      counts: { toReplenish: 0, unavailable: 1, semiFinishedPending: 1 },
      passedWorkOrders: 1,
      releasedWorkOrderIds: [1],
      shortWorkOrderIds: [1],
      rows: [
        row({
          key: '1-unavailable-2',
          kind: 'unavailable',
          itemCode: 'SYN-IT-2',
          readyByDate: '2026-12-08',
          readyByPassed: true,
        }),
        row({
          key: '1-semiFinishedPending-3',
          kind: 'semiFinishedPending',
          itemCode: 'SYN-IT-3',
          readyByDate: '',
        }),
      ],
    });

    expect(screen.getByText(tr.summary.unavailable(1))).toBeInTheDocument();
    expect(screen.getByText(tr.summary.semiFinishedPending(1))).toBeInTheDocument();
    expect(screen.getByText(tr.passed(1))).toBeInTheDocument();
    expect(screen.getByRole('link', { name: tr.openShortage })).toHaveAttribute(
      'href',
      '/production/material-issue-requests?short=1',
    );

    await user.click(screen.getByRole('button', { name: tr.showDetail }));
    expect(screen.getByText(tr.passedChip('12-08'))).toBeInTheDocument();
  });

  it('배포하면서 만든 자재 창고 요청이 있으면 그 건수를 알리고 다시 요청하라고 하지 않는다', async () => {
    const urls = renderBanner(shortNotice([1]), [requestFor(71, 1), requestFor(72, 9)]);

    expect(await screen.findByText(tr.requests.sent(1))).toBeInTheDocument();
    expect(screen.queryByText(tr.requests.missing(1))).toBeNull();
    expect(screen.queryByRole('link', { name: tr.openReadiness })).toBeNull();
    expect(screen.getByRole('link', { name: tr.openRequests })).toHaveAttribute(
      'href',
      '/production/warehouse-replenishment?plant=1&id=71',
    );
    expect(urls[0]?.searchParams.get('requestTypeCode')).toBe('REPLENISHMENT');
  });

  it('요청이 없거나 취소된 작업지시만 세어 자재 준비 현황에서 확인하게 한다', async () => {
    renderBanner(shortNotice([1, 2, 3]), [requestFor(71, 1), requestFor(72, 2, 'CANCELLED')]);

    expect(await screen.findByText(tr.requests.sent(1))).toBeInTheDocument();
    expect(screen.getByText(tr.requests.missing(2))).toBeInTheDocument();
    expect(screen.getByRole('link', { name: tr.openReadiness })).toHaveAttribute(
      'href',
      '/production/material-readiness?plant=1',
    );
  });

  it('부족한 자재가 없다고 받은 작업지시도 요청이 만들어졌으면 건수에 넣는다', async () => {
    renderBanner({ ...shortNotice([1]), releasedWorkOrderIds: [1, 2] }, [
      requestFor(71, 1),
      requestFor(72, 2),
    ]);

    expect(await screen.findByText(tr.requests.sent(2))).toBeInTheDocument();
    expect(screen.queryByText(tr.requests.missing(1))).toBeNull();
  });

  it('부족한 자재가 없어도 만들어진 요청은 알리고, 펼칠 자재가 없으면 자세히 단추를 두지 않는다', async () => {
    renderBanner(
      {
        counts: { toReplenish: 0, unavailable: 0, semiFinishedPending: 0 },
        passedWorkOrders: 0,
        releasedWorkOrderIds: [1],
        shortWorkOrderIds: [],
        rows: [],
      },
      [requestFor(71, 1)],
    );

    expect(await screen.findByText(tr.requests.sent(1))).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: tr.showDetail })).toBeNull();
  });

  it('요청을 조회하지 못하면 요청이 없다고 단정하지 않는다', async () => {
    renderBanner(shortNotice([1]), 'fail');

    expect(await screen.findByText(tr.requests.failed)).toBeInTheDocument();
    expect(screen.queryByText(tr.requests.missing(1))).toBeNull();
  });
});
