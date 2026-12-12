import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation } from 'react-router';
import { describe, expect, it } from 'vitest';

import { SERVER_STATUS_WORDS } from '../../patterns/status-words';
import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubFetch,
  type StubRoute,
} from '../../test/api-harness';
import { pickDateRange } from '../../test/date-picker';
import { PROGRESS_WORDS } from './progress';
import { ErpProductionOrderScreen } from './screen';
import type { ErpProductionOrder } from './types';

const t = messages.erpProductionOrder;
const LIST_PATH = '/planning/production-orders';
const exact = (request: Request, path: string): boolean => new URL(request.url).pathname === path;
const page = (items: unknown[]) => ({ items, page: { page: 1, size: 200, total: items.length } });

const order: ErpProductionOrder = {
  productionOrderId: 901,
  productionOrderNo: 'SYN-EWO-901',
  erpOrderNo: 'SYN-EWO-901',
  businessUnitId: 2101,
  plantId: 3101,
  itemId: 7101,
  orderQty: 1200,
  uomId: 8101,
  statusCode: 'UPDATED',
  plannedStartDate: '2026-10-08',
  erpOperationNo: '010',
  erpStorageLocationCode: 'SYN-SL1',
  erpReworkFlag: 'N',
  expandedWorkOrderCount: 0,
  plannedWorkOrderCount: 0,
  progressStatusCode: 'PARTIAL',
};

const bareOrder: ErpProductionOrder = {
  productionOrderId: 902,
  productionOrderNo: 'SYN-EWO-902',
  itemId: 7101,
  orderQty: 5,
  uomId: 8101,
  statusCode: 'RECEIVED',
};

const codeValues = (groupCode: string | null): unknown[] => {
  if (groupCode === 'PRODUCTION_ORDER_STATUS') {
    return [
      { codeValueId: 1, code: 'RECEIVED', codeName: '합성 수신', displayOrder: 1, isActive: true },
      { codeValueId: 2, code: 'UPDATED', codeName: '합성 수정됨', displayOrder: 2, isActive: true },
    ];
  }
  if (groupCode === 'SL_TYPE') {
    return [
      { codeValueId: 3, code: 'SYN-SL1', codeName: '합성 창고', displayOrder: 1, isActive: true },
    ];
  }
  return [];
};

const references: StubRoute[] = [
  {
    match: (request) => exact(request, '/mdm/code-values'),
    respond: (request) =>
      jsonResponse(page(codeValues(new URL(request.url).searchParams.get('codeGroupCode')))),
  },
  {
    match: (request) => exact(request, '/mdm/uoms'),
    respond: () =>
      jsonResponse(page([{ uomId: 8101, uomCode: 'SYN-EA', uomName: 'each', isActive: true }])),
  },
  {
    match: (request) => exact(request, '/mdm/items/7101'),
    respond: () =>
      jsonResponse({ item: { itemId: 7101, itemCode: 'SYN-ITEM', itemName: '합성 품목' } }),
  },
];

const normalRoutes: StubRoute[] = [
  ...references,
  {
    match: (request) => exact(request, LIST_PATH),
    respond: () =>
      jsonResponse({ items: [order, bareOrder], page: { page: 1, size: 20, total: 2 } }),
  },
];

const recordingFetch = (routes: StubRoute[]): { fetch: StubFetch; requests: Request[] } => {
  const requests: Request[] = [];
  const stub = createStubFetch(routes);
  return {
    requests,
    fetch: async (request) => {
      requests.push(request);
      return stub(request);
    },
  };
};

const listUrls = (requests: Request[]): URL[] =>
  requests
    .map((request) => new URL(request.url))
    .filter((url) => url.pathname === LIST_PATH)
    .filter((url) => url.searchParams.get('size') !== '1');

const LocationProbe = () => {
  const location = useLocation();
  return <output data-testid="location">{location.search}</output>;
};

const findRow = async (orderNo: string): Promise<HTMLElement> => {
  const listPane = screen.getByRole('region', { name: t.panes.list });
  const cell = await within(listPane).findByText(orderNo);
  const row = cell.closest('tr');
  expect(row).not.toBeNull();
  return row as HTMLElement;
};

describe('ErpProductionOrderScreen', () => {
  it('주소의 조건을 계약 밖 질의까지 실어 목록을 부르고, 값을 이름으로 풀어 목록에 보인다', async () => {
    const { fetch, requests } = recordingFetch(normalRoutes);
    renderWithProviders(<ErpProductionOrderScreen />, {
      fetch,
      route: '/?status=UPDATED&item=7101&from=2026-10-01&to=2026-10-31&q=SYN',
    });

    const cells = within(await findRow('SYN-EWO-901'));
    const url = listUrls(requests)[0];
    expect(url?.searchParams.get('statusCode')).toBe('UPDATED');
    expect(url?.searchParams.get('itemId')).toBe('7101');
    expect(url?.searchParams.get('plannedStartDateFrom')).toBe('2026-10-01');
    expect(url?.searchParams.get('plannedStartDateTo')).toBe('2026-10-31');
    expect(url?.searchParams.get('q')).toBe('SYN');
    expect(url?.searchParams.has('dueDateFrom')).toBe(false);

    expect((await cells.findAllByText('SYN-ITEM')).length).toBeGreaterThan(0);
    expect(cells.getAllByText('합성 품목').length).toBeGreaterThan(0);
    expect(cells.queryByText('SYN-ITEM · 합성 품목')).toBeNull();
    expect(await cells.findByText('1,200 SYN-EA')).toBeInTheDocument();
    expect(cells.getByText('2026-10-08')).toBeInTheDocument();
    expect(
      await cells.findByText(SERVER_STATUS_WORDS.PRODUCTION_ORDER_STATUS.UPDATED),
    ).toBeInTheDocument();
    expect(cells.getByText('010')).toBeInTheDocument();
    expect(await cells.findByText('SYN-SL1 · 합성 창고')).toBeInTheDocument();
    expect(cells.getByText('N')).toBeInTheDocument();
    const listPane = screen.getByRole('region', { name: t.panes.list });
    expect(within(listPane).queryByRole('columnheader', { name: t.fields.dueDate })).toBeNull();

    expect(requests.some((r) => new URL(r.url).pathname.startsWith(`${LIST_PATH}/`))).toBe(false);
    expect(requests.some((r) => exact(r, '/mdm/business-units'))).toBe(false);
    expect(requests.some((r) => exact(r, '/mdm/plants'))).toBe(false);
  });

  it('비어 온 칸은 표시 기호로 낸다', async () => {
    const { fetch } = recordingFetch(normalRoutes);
    renderWithProviders(<ErpProductionOrderScreen />, { fetch });

    const row = await findRow('SYN-EWO-902');
    expect(within(row).getAllByText(t.values.missing)).toHaveLength(5);
  });

  it('진행 열은 생산 진행을 표지로 보인다', async () => {
    const { fetch } = recordingFetch(normalRoutes);
    renderWithProviders(<ErpProductionOrderScreen />, { fetch });

    const row = within(await findRow('SYN-EWO-901'));
    expect(row.getByText(PROGRESS_WORDS.PARTIAL)).toBeInTheDocument();
    expect(
      within(screen.getByRole('region', { name: t.panes.list })).getByRole('columnheader', {
        name: t.fields.progress,
      }),
    ).toBeInTheDocument();
  });

  it('진행은 기본 전체라 조건을 싣지 않고, 진행 라벨(칩)은 두지 않는다', async () => {
    const { fetch, requests } = recordingFetch(normalRoutes);
    renderWithProviders(
      <>
        <ErpProductionOrderScreen />
        <LocationProbe />
      </>,
      { fetch, route: '/?status=UPDATED&page=2' },
    );
    await findRow('SYN-EWO-901');
    expect(listUrls(requests)[0]?.searchParams.has('progress')).toBe(false);
    expect(screen.queryByRole('group', { name: t.progress.group })).toBeNull();
  });

  it('상세 상자도 줄 고르기도 없이 목록만 보이고, 쓰기·계획으로 가는 길이 없다(사용자 지시 2026-11-25)', async () => {
    const { fetch, requests } = recordingFetch(normalRoutes);
    renderWithProviders(<ErpProductionOrderScreen />, { fetch, route: '/?sel=901' });

    expect(screen.queryByText(/고칠 수 없습니다/)).not.toBeInTheDocument();
    const row = await findRow('SYN-EWO-901');
    expect(screen.queryByRole('region', { name: t.panes.detail })).toBeNull();
    expect(within(row).queryByRole('button', { name: 'SYN-EWO-901' })).toBeNull();
    expect(requests.some((r) => new URL(r.url).pathname.startsWith(`${LIST_PATH}/`))).toBe(false);

    expect(requests.every((request) => request.method === 'GET')).toBe(true);
    expect(screen.queryByRole('button', { name: /저장|수정|삭제|등록|전개|편성/ })).toBeNull();
    expect(screen.queryAllByRole('link')).toHaveLength(0);
  });

  it('조회 조건을 고쳐 조회하면 새 조건으로 부른다 — 초기화는 바뀐 것이 생겨야 나타난다', async () => {
    const { fetch, requests } = recordingFetch(normalRoutes);
    renderWithProviders(<ErpProductionOrderScreen />, { fetch });
    const user = userEvent.setup();

    await findRow('SYN-EWO-901');
    expect(screen.queryByRole('button', { name: messages.common.reset })).toBeNull();

    await pickDateRange(
      user,
      screen.getByLabelText(t.filters.plannedStartDateFrom),
      screen.getByLabelText(t.filters.plannedStartDateTo),
      '2026-10-05',
      '2026-10-09',
    );
    expect(screen.getByRole('button', { name: messages.common.reset })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    await waitFor(() => {
      expect(listUrls(requests).at(-1)?.searchParams.get('plannedStartDateFrom')).toBe(
        '2026-10-05',
      );
      expect(listUrls(requests).at(-1)?.searchParams.get('plannedStartDateTo')).toBe('2026-10-09');
    });
  });

  it('상태는 「조건 더보기」에 접혀 있고, 걸린 상태는 이름 칩으로 알리며 ×가 상태만 풀어 다시 조회한다', async () => {
    const { fetch, requests } = recordingFetch(normalRoutes);
    renderWithProviders(
      <>
        <ErpProductionOrderScreen />
        <LocationProbe />
      </>,
      { fetch, route: '/?q=SYN&status=UPDATED' },
    );
    const user = userEvent.setup();
    const removeStatus = messages.common.filterMore.remove(t.fields.status);

    await findRow('SYN-EWO-901');
    expect(screen.queryByRole('combobox', { name: t.filters.statusSelect })).toBeNull();
    expect(await screen.findByText(t.filters.chip(t.fields.status, '합성 수정됨'))).toBeVisible();
    expect(screen.queryByText(t.filters.chip(t.fields.q, 'SYN'))).toBeNull();

    const more = screen.getByRole('button', { name: messages.common.filterMore.open });
    await user.click(more);
    expect(screen.getByRole('combobox', { name: t.filters.statusSelect })).toHaveTextContent(
      '합성 수정됨',
    );
    expect(screen.queryByRole('button', { name: removeStatus })).toBeNull();

    await user.click(screen.getByRole('button', { name: messages.common.filterMore.close }));
    await user.click(screen.getByRole('button', { name: removeStatus }));

    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(/^\?q=SYN$/));
    expect(listUrls(requests).at(-1)?.searchParams.has('statusCode')).toBe(false);
    expect(listUrls(requests).at(-1)?.searchParams.get('q')).toBe('SYN');
    expect(screen.queryByRole('button', { name: removeStatus })).toBeNull();
  });

  it('쪽 크기는 처음 20 을 싣고, 주소에 고른 크기가 있으면 그 크기를 서버에 그대로 싣는다', async () => {
    const first = recordingFetch(normalRoutes);
    const { unmount } = renderWithProviders(<ErpProductionOrderScreen />, { fetch: first.fetch });
    await findRow('SYN-EWO-901');
    expect(listUrls(first.requests)[0]?.searchParams.get('size')).toBe('20');
    unmount();

    const chosen = recordingFetch(normalRoutes);
    renderWithProviders(<ErpProductionOrderScreen />, { fetch: chosen.fetch, route: '/?size=50' });
    await findRow('SYN-EWO-901');
    expect(listUrls(chosen.requests)[0]?.searchParams.get('size')).toBe('50');
  });

  it('목록 실패를 빈 결과로 바꾸지 않는다', async () => {
    const { fetch } = recordingFetch([
      ...references,
      {
        match: (request) => exact(request, LIST_PATH),
        respond: () => jsonResponse({ message: 'synthetic failure' }, { status: 500 }),
      },
    ]);
    renderWithProviders(<ErpProductionOrderScreen />, { fetch });

    expect(await screen.findByText(t.listLoadFailedTitle)).toBeInTheDocument();
    expect(screen.queryByText(t.empty.title)).not.toBeInTheDocument();
  });
});
