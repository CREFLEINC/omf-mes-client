import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { DELIVERY_WORDS } from './delivery-table';
import { RESULT_WORDS } from './dispatch-table';
import { defaultPeriod, toPeriodQuery, validatePeriod } from './period';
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
const isPicked = (row: HTMLElement): boolean =>
  row.querySelector('.row-pick[aria-current="true"]') !== null;

describe('period', () => {
  it('31일까지는 조회할 수 있고 넘으면 막는다', () => {
    expect(validatePeriod({ from: '2026-10-01', to: '2026-10-31' })).toBeNull();
    expect(validatePeriod({ from: '2026-10-01', to: '2026-11-01' })).toBe(t.errors.periodTooLong);
    expect(validatePeriod({ from: '2026-10-21', to: '2026-10-20' })).toBe(t.errors.periodReversed);
    expect(validatePeriod({ from: '', to: '2026-10-20' })).toBe(t.errors.periodRequired);
  });

  it('끝은 다음 날 0시다 — 월말·연말도 넘긴다', () => {
    expect(toPeriodQuery({ from: '2026-12-25', to: '2026-12-31' }, 420)).toEqual({
      from: '2026-12-25T00:00:00+07:00',
      to: '2027-01-01T00:00:00+07:00',
    });
  });

  it('기본 기간은 오늘을 포함한 7일이다', () => {
    expect(defaultPeriod(new Date(2026, 9, 21))).toEqual({ from: '2026-10-15', to: '2026-10-21' });
  });
});

describe('DispatchHistoryScreen', () => {
  it('US8-1 이벤트·부서·대상·결과·알림 수·Zalo 집계를 보인다', async () => {
    setup();

    const row = (await dispatchPane().findByText('WO-20261021-001')).closest('tr') as HTMLElement;
    expect(within(row).getByText('생산 마감')).toBeInTheDocument();
    expect(within(row).getByText('생산1팀')).toBeInTheDocument();
    expect(within(row).getByText(RESULT_WORDS.NOTIFIED)).toBeInTheDocument();
    expect(within(row).getByText('3')).toBeInTheDocument();
    expect(within(row).getByText(t.zaloSummary(2, 1, 0, 0, 0))).toBeInTheDocument();
  });

  it('US8-3 알리지 않은 이유를 이벤트 단위 문구로 보인다', async () => {
    setup({
      dispatches: [
        dispatch(9002, {
          dispatchStatus: 'SKIPPED',
          skipReasonCode: 'EVENT_DISABLED',
          notificationCount: 0,
        }),
        dispatch(9003, {
          dispatchStatus: 'SKIPPED',
          skipReasonCode: 'DEPARTMENT_UNRESOLVED',
          departmentId: null,
          departmentName: null,
          notificationCount: 0,
        }),
      ],
    });

    expect(
      await dispatchPane().findByText(`${RESULT_WORDS.SKIPPED}: ${t.skipReasons.EVENT_DISABLED}`),
    ).toBeInTheDocument();
    expect(
      dispatchPane().getByText(`${RESULT_WORDS.SKIPPED}: ${t.skipReasons.DEPARTMENT_UNRESOLVED}`),
    ).toBeInTheDocument();
  });

  it('조건은 주소에서 읽어 RFC3339 기간과 함께 쿼리로 보낸다', async () => {
    const { dispatchQueries } = setup({
      route: `${ROUTE}&event=WORK_ORDER_CLOSED&dept=7&result=SKIPPED&page=2`,
    });

    await waitFor(() => expect(dispatchQueries.length).toBeGreaterThan(0));
    const params = (dispatchQueries.at(-1) as URL).searchParams;
    expect(params.get('from')).toMatch(/^2026-10-15T00:00:00[+-]\d{2}:\d{2}$/);
    expect(params.get('to')).toMatch(/^2026-10-22T00:00:00[+-]\d{2}:\d{2}$/);
    expect(params.get('eventCode')).toBe('WORK_ORDER_CLOSED');
    expect(params.get('departmentId')).toBe('7');
    expect(params.get('status')).toBe('SKIPPED');
    expect(params.get('page')).toBe('2');
  });

  it('31일을 넘는 기간은 조회하지 않고 그 사유를 보인다', async () => {
    const { dispatchQueries } = setup({
      route: '/notification/dispatch-history?from=2026-09-01&to=2026-10-21',
    });

    expect(await dispatchPane().findByText(t.errors.periodTooLong)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.filters.search })).toBeDisabled();
    expect(dispatchQueries).toHaveLength(0);
  });

  it('기간은 날짜 선택 부품으로 고르고, 기간 오류로 잠긴 [조회]는 그 사유를 가리킨다(#189 C-12·C-4)', async () => {
    setup({ route: '/notification/dispatch-history?from=2026-09-01&to=2026-10-21' });

    await dispatchPane().findByText(t.errors.periodTooLong);
    expect(document.querySelector('input[type="date"]')).toBeNull();
    expect(screen.getByLabelText(messages.common.startDate)).toBeInTheDocument();
    expect(screen.getByLabelText(messages.common.endDate)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.filters.search })).toHaveAccessibleDescription(
      t.errors.periodTooLong,
    );
  });

  it('부서 선택지는 「이름 (코드)」, Zalo 집계는 쉼표로 나열한다(#189 C-13)', async () => {
    const user = userEvent.setup();
    setup();

    await dispatchPane().findByText('WO-20261021-001');
    expect(t.zaloSummary(2, 1, 0, 0, 3)).toBe('성공 2, 실패 1, 대기 0, 만료 0, 번호없음 3');
    await user.click(screen.getByRole('button', { name: messages.common.filterMore.open }));
    await user.click(screen.getByRole('combobox', { name: t.filters.departmentSelect }));
    expect(await screen.findByRole('option', { name: '생산1팀 (D-PRD1)' })).toBeInTheDocument();
  });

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
    expect(within(sending).getByText(DELIVERY_WORDS.PENDING)).toBeInTheDocument();
    expect(deliveryPane().getByText('-108 전화번호 오류')).toBeInTheDocument();
    expect(deliveryPane().getAllByText('091*****78')).toHaveLength(3);
  });

  it('Zalo 상세 상태 필터는 「대기」로 PENDING·SENDING 을 함께 거른다', async () => {
    const user = userEvent.setup();
    setup({
      route: `${ROUTE}&selected=9001`,
      deliveries: [
        delivery(1),
        delivery(2, { status: 'SENDING' }),
        delivery(3, { status: 'PENDING' }),
      ],
    });

    await deliveryPane().findByText('수신자 1');
    await user.click(deliveryPane().getByRole('combobox', { name: t.filters.deliveryStatus }));
    await user.click(await screen.findByRole('option', { name: t.deliveryStatus.PENDING }));

    expect(deliveryPane().queryByText('수신자 1')).toBeNull();
    expect(deliveryPane().getByText('수신자 2')).toBeInTheDocument();
    expect(deliveryPane().getByText('수신자 3')).toBeInTheDocument();
  });

  it('행을 고르면 오른쪽 상세 상자 제목에 대상, 요약 상자에 이벤트·발생 시각을 보이고 행을 선택으로 표시한다', async () => {
    const user = userEvent.setup();
    setup({ dispatches: [dispatch(9001), dispatch(9002, { targetLabel: 'WO-20261021-002' })] });

    await user.click(await dispatchPane().findByText('WO-20261021-002'));

    const detail = await screen.findByRole('region', { name: 'WO-20261021-002' });
    expect(within(detail).getByRole('heading', { name: 'WO-20261021-002' })).toBeInTheDocument();
    const fact = (label: string) =>
      within(detail).getByText(label, { selector: 'dt' }).nextElementSibling as HTMLElement;
    expect(fact(t.columns.event)).toHaveTextContent('생산 마감');
    expect(fact(t.columns.occurredAt).textContent).toMatch(/^2026-10-21 /);
    expect(within(detail).getByRole('heading', { name: t.panes.deliveries })).toBeInTheDocument();
    const row = dispatchPane().getByText('WO-20261021-002').closest('tr') as HTMLElement;
    expect(isPicked(row)).toBe(true);
    expect(isPicked(dispatchPane().getByText('WO-20261021-001').closest('tr') as HTMLElement)).toBe(
      false,
    );
  });

  it('고른 행을 한 번 더 누르면 선택이 풀리고 상세 상자가 닫힌다', async () => {
    const user = userEvent.setup();
    setup({ dispatches: [dispatch(9001), dispatch(9002, { targetLabel: 'WO-20261021-002' })] });

    await user.click(await dispatchPane().findByText('WO-20261021-002'));
    await screen.findByRole('region', { name: 'WO-20261021-002' });
    const row = dispatchPane().getByText('WO-20261021-002').closest('tr') as HTMLElement;
    expect(isPicked(row)).toBe(true);

    await user.click(dispatchPane().getByText('WO-20261021-002'));
    await waitFor(() => expect(isPicked(row)).toBe(false));
    expect(screen.queryByRole('region', { name: 'WO-20261021-002' })).toBeNull();
  });

  it('주소의 selected 로 열면 상세 상자가 그 건으로 열리고 행이 선택으로 보인다', async () => {
    setup({ route: `${ROUTE}&selected=9001` });

    const detail = await screen.findByRole('region', { name: 'WO-20261021-001' });
    await within(detail).findByText('수신자 1');
    const row = (await dispatchPane().findByText('WO-20261021-001')).closest('tr') as HTMLElement;
    expect(isPicked(row)).toBe(true);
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

  it('[초기화]는 처음 값(기본 7일 · 조건 없음)이면 없고, 조회 단추 오른쪽에 조건 더보기가 선다(#358)', async () => {
    setup({ route: '/notification/dispatch-history' });

    await dispatchPane().findByText('WO-20261021-001');
    expect(screen.queryByRole('button', { name: t.workspace.clear })).toBeNull();
    const search = screen.getByRole('button', { name: t.filters.search });
    const more = screen.getByRole('button', { name: messages.common.filterMore.open });
    expect(search.parentElement).toBe(more.parentElement);
    expect(search.compareDocumentPosition(more) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('결과가 없으면 빈 안내를 보인다', async () => {
    setup({ dispatches: [] });

    expect(await dispatchPane().findByText(t.state.empty)).toBeInTheDocument();
  });
});
