import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { DispatchHistoryScreen } from './screen';
import type { Delivery as ZaloDelivery, Dispatch as NotificationDispatch } from './types';

const t = messages.dispatchHistory;

const dispatch = (
  id: number,
  overrides: Partial<NotificationDispatch> = {},
): NotificationDispatch => ({
  notificationEventId: id,
  eventCode: 'WORK_ORDER_CLOSED',
  occurredAt: '2026-10-21T07:10:00Z',
  departmentId: 7,
  departmentName: '생산1팀',
  targetTypeCode: 'WORK_ORDER',
  targetId: 501,
  targetLabel: 'WO-20261021-001',
  dispatchStatus: 'NOTIFIED',
  skipReasonCode: null,
  notificationCount: 3,
  zalo: { pending: 0, sent: 2, failed: 1, expired: 0, skippedNoPhone: 0 },
  ...overrides,
});

const delivery = (id: number, overrides: Partial<ZaloDelivery> = {}): ZaloDelivery => ({
  zaloDeliveryId: id,
  notificationEventId: 9001,
  eventCode: 'WORK_ORDER_CLOSED',
  occurredAt: '2026-10-21T07:10:00Z',
  departmentName: '생산1팀',
  targetLabel: 'WO-20261021-001',
  recipientUserId: 41,
  recipientName: `수신자 ${String(id)}`,
  phoneMasked: '091*****78',
  status: 'SENT',
  attemptCount: 1,
  lastErrorCode: null,
  lastErrorMessage: null,
  sentAt: '2026-10-21T07:10:20Z',
  trackingId: `ne9001-u41-${String(id)}`,
  ...overrides,
});

const ROUTE = '/notification/dispatch-history?from=2026-10-15&to=2026-10-21';

const setup = (
  options: {
    route?: string;
    dispatches?: NotificationDispatch[];
    deliveries?: ZaloDelivery[];
  } = {},
) => {
  const dispatchQueries: URL[] = [];
  const countQueries: URL[] = [];
  const deliveryQueries: URL[] = [];
  const items = options.dispatches ?? [dispatch(9001)];
  renderWithProviders(<DispatchHistoryScreen />, {
    fetch: createStubFetch([
      {
        match: (request) => new URL(request.url).pathname === '/app/notification-dispatches',
        respond: (request) => {
          const url = new URL(request.url);
          if (url.searchParams.get('size') === '1') {
            countQueries.push(url);
            const status = url.searchParams.get('status');
            const total = items.filter((item) => item.dispatchStatus === status).length;
            return jsonResponse({ items: [], page: { page: 1, size: 1, total } });
          }
          dispatchQueries.push(url);
          return jsonResponse({ items, page: { page: 1, size: 50, total: items.length } });
        },
      },
      {
        match: (request) => new URL(request.url).pathname === '/app/zalo-deliveries',
        respond: (request) => {
          const url = new URL(request.url);
          deliveryQueries.push(url);
          if (!url.searchParams.has('from') || !url.searchParams.has('to')) {
            return jsonResponse(
              { code: 'REQUIRED', message: '기간이 필요합니다' },
              { status: 400 },
            );
          }
          const rows = options.deliveries ?? [delivery(1)];
          return jsonResponse({ items: rows, page: { page: 1, size: 200, total: rows.length } });
        },
      },
      {
        match: (request) => new URL(request.url).pathname === '/app/notification-events',
        respond: () =>
          jsonResponse({
            items: [
              { eventCode: 'WORK_ORDER_CLOSED', eventName: '생산 마감' },
              { eventCode: 'WORK_SESSION_STOPPED', eventName: '생산 중단' },
            ],
          }),
      },
      {
        match: (request) => new URL(request.url).pathname === '/mdm/departments',
        respond: () =>
          jsonResponse({
            items: [
              {
                departmentId: 7,
                departmentCode: 'D-PRD1',
                departmentName: '생산1팀',
                parentDepartmentId: null,
                businessUnitId: null,
                isActive: true,
              },
            ],
            page: { page: 1, size: 100, total: 1 },
          }),
      },
    ]),
    route: options.route ?? ROUTE,
  });
  return { dispatchQueries, countQueries, deliveryQueries };
};

const dispatchPane = () => within(screen.getByRole('region', { name: t.workspace.list }));
const deliveryPane = () => within(screen.getByRole('region', { name: t.panes.deliveries }));
const resultChips = () => within(screen.getByRole('group', { name: t.filters.result }));

describe('DispatchHistoryScreen', () => {
  it('부서는 조건 더보기에 접히고, 걸린 부서는 칩으로 보이며 × 가 그 조건만 풀어 다시 조회한다', async () => {
    const user = userEvent.setup();
    const { dispatchQueries } = setup({ route: `${ROUTE}&dept=7&result=SKIPPED` });

    await dispatchPane().findByText('WO-20261021-001');
    expect(screen.queryByRole('combobox', { name: t.filters.departmentSelect })).toBeNull();
    expect(await screen.findByText(t.filters.chipDepartment('생산1팀 (D-PRD1)'))).toBeVisible();
    expect(screen.getAllByRole('button', { name: /조건 제거$/ })).toHaveLength(1);

    await user.click(
      screen.getByRole('button', {
        name: messages.common.filterMore.remove(t.filters.department),
      }),
    );

    await waitFor(() =>
      expect((dispatchQueries.at(-1) as URL).searchParams.get('departmentId')).toBeNull(),
    );
    expect((dispatchQueries.at(-1) as URL).searchParams.get('status')).toBe('SKIPPED');
  });

  it('US8-1 행을 고르면 기간과 함께 Zalo 발송 상세를 부르고 SENDING 을 「대기」로 보인다', async () => {
    const user = userEvent.setup();
    const { deliveryQueries } = setup({
      deliveries: [
        delivery(1),
        delivery(2, { status: 'SENDING', sentAt: null }),
        delivery(3, { status: 'FAILED', lastErrorCode: '-108', lastErrorMessage: '전화번호 오류' }),
      ],
    });

    await dispatchPane().findByText('WO-20261021-001');
    expect(screen.getByText(t.workspace.selectTitle)).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: t.panes.deliveries })).toBeNull();
    await user.click(dispatchPane().getByText('WO-20261021-001'));

    await waitFor(() =>
      expect(deliveryQueries.at(-1)?.searchParams.get('notificationEventId')).toBe('9001'),
    );
    const deliveryParams = (deliveryQueries.at(-1) as URL).searchParams;
    expect(deliveryParams.get('from')).toMatch(/^2026-10-15T00:00:00[+-]\d{2}:\d{2}$/);
    expect(deliveryParams.get('to')).toMatch(/^2026-10-22T00:00:00[+-]\d{2}:\d{2}$/);
    const sending = (await deliveryPane().findByText('수신자 2')).closest('tr') as HTMLElement;
    expect(within(sending).getByText(t.deliveryStatus.PENDING)).toBeInTheDocument();
    expect(deliveryPane().getByText('-108 전화번호 오류')).toBeInTheDocument();
    expect(deliveryPane().getAllByText('091*****78')).toHaveLength(3);
  });

  it('[초기화]는 기본 7일 · 조건 없음으로 되돌려 다시 조회한다(#358)', async () => {
    const user = userEvent.setup();
    const { dispatchQueries } = setup({ route: `${ROUTE}&result=SKIPPED` });

    await dispatchPane().findByText('WO-20261021-001');
    expect((dispatchQueries.at(-1) as URL).searchParams.get('status')).toBe('SKIPPED');
    await user.click(screen.getByRole('button', { name: t.workspace.clear }));

    await waitFor(() =>
      expect((dispatchQueries.at(-1) as URL).searchParams.get('status')).toBeNull(),
    );
    expect(screen.queryByRole('button', { name: t.workspace.clear })).toBeNull();
  });
});
