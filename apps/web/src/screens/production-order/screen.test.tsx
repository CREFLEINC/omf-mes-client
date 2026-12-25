import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router';
import { useState, type ReactNode } from 'react';
import { describe, expect, it } from 'vitest';

import { SessionProvider, type Session } from '../../patterns/session';
import { jsonResponse, renderWithProviders, type StubFetch } from '../../test/api-harness';
import { headerText } from '../../test/header-text';
import { SYNTHETIC_SESSION } from '../../test/session-harness';
import { ProductionOrderScreen } from './screen';

const t = messages.erpWorkOrderFlow;
const path = (request: Request) => new URL(request.url).pathname;
const page = (items: unknown[]) => ({ items, page: { page: 1, size: 50, total: items.length } });

const order = (
  id: number,
  no: string,
  autoPlan: unknown,
  expanded = 0,
  worklistState = 'ACTION_REQUIRED',
  worklistReasons?: { code: string; workOrderCount: number }[],
) => ({
  productionOrderId: id,
  productionOrderNo: no,
  erpOrderNo: `ERP-${no}`,
  itemId: 7101,
  orderQty: 500,
  uomId: 8101,
  plannedStartDate: '2026-10-20',
  dueDate: '2026-10-31',
  statusCode: 'RECEIVED',
  expandedWorkOrderCount: expanded,
  plannedWorkOrderCount: expanded,
  autoPlan,
  worklistState,
  ...(worklistReasons === undefined ? {} : { worklistReasons }),
});

const REVIEW = order(701, 'SYN-PO-701', {
  status: 'NEEDS_REVIEW',
  reasons: ['BOM_MISSING', 'ROUTING_MISSING'],
});
const DONE_BLOCKED = order(
  702,
  'SYN-PO-702',
  { status: 'DONE', reasons: [] },
  2,
  'ACTION_REQUIRED',
  [{ code: 'WORK_ORDER_LINE_MISSING', workOrderCount: 1 }],
);
const DONE_READY = order(703, 'SYN-PO-703', { status: 'DONE', reasons: [] }, 1, 'RELEASE_PENDING');

const workOrder = (
  id: number,
  productionOrderId: number,
  line: number | null,
  extra: object = {},
) => ({
  workOrderId: id,
  workOrderNo: `SYN-WO-${String(id)}`,
  productionPlanId: 1,
  routingOperationId: 1,
  itemId: 7101,
  orderQty: 500,
  uomId: 8101,
  workOrderTypeCode: 'NORMAL',
  priorityNo: 100,
  statusCode: 'PLANNED',
  productionOrderId,
  ...(line === null ? {} : { productionLineId: line }),
  ...extra,
});

interface Options {
  orders: unknown[];
  released?: number[];
  forbidden?: boolean;
  plants?: { plantId: number; plantCode: string; plantName: string; isActive: boolean }[];
  oaCodes?: string[];
}

const stub = ({
  orders,
  released = [],
  forbidden = false,
  plants = [],
  oaCodes = [],
}: Options): { fetch: StubFetch; requests: Request[] } => {
  const requests: Request[] = [];
  const pending = [
    workOrder(9001, 702, null),
    workOrder(9002, 702, 11),
    workOrder(9003, 703, 11),
    workOrder(9004, 703, 11, { statusCode: 'CANCELLED' }),
  ];
  const fetch: StubFetch = async (request) => {
    requests.push(request.clone());
    const url = new URL(request.url);
    if (url.pathname.endsWith('/material-requirements')) return jsonResponse({ items: [] });
    if (path(request) === '/planning/production-orders' && forbidden) {
      return jsonResponse(
        { errors: [{ scope: 'screen', code: 'PERMISSION_DENIED', message: '권한이 없습니다.' }] },
        { status: 403 },
      );
    }
    if (path(request) === '/planning/production-orders') {
      const state = url.searchParams.get('worklistState');
      const filtered = (orders as { worklistState: string }[]).filter(
        (item) => state === null || item.worklistState === state,
      );
      return jsonResponse(page(filtered));
    }
    if (path(request) === '/production/work-orders') {
      const owner = url.searchParams.get('productionOrderId');
      return jsonResponse(
        page(
          pending.filter(
            (item) =>
              !released.includes(item.workOrderId) &&
              (owner === null || String(item.productionOrderId) === owner),
          ),
        ),
      );
    }
    if (path(request) === '/planning/production-plans')
      return jsonResponse(
        page(
          pending.map((item) => ({
            productionPlanId: item.productionPlanId,
            productionOrderId: item.productionOrderId,
            planDate: '2099-01-01',
          })),
        ),
      );
    if (/^\/planning\/production-plans\/\d+$/.test(path(request)))
      return jsonResponse({
        productionPlanId: Number(path(request).split('/').at(-1)),
        planDate: '2099-01-01',
      });
    const detail = /^\/production\/work-orders\/(\d+)$/.exec(path(request));
    if (detail !== null && request.method === 'GET') {
      const id = Number(detail[1]);
      const base = pending.find((item) => item.workOrderId === id);
      return jsonResponse(
        id !== 9001 ? { ...base, defaultFgLocationId: 2, defaultScrapLocationId: 3 } : base,
        { headers: { ETag: '"1"' } },
      );
    }
    if (/:release$/.test(path(request)) && request.method === 'POST') {
      const id = Number(/work-orders\/(\d+):release/.exec(path(request))?.[1]);
      released.push(id);
      return jsonResponse({
        ...pending.find((item) => item.workOrderId === id),
        statusCode: 'RELEASED',
      });
    }
    const itemId = Number(/^\/mdm\/items\/(710[12])$/.exec(path(request))?.[1]);
    if (itemId > 0) {
      return jsonResponse({
        item: {
          itemId,
          itemCode: itemId === 7101 ? 'SYN-ITEM' : 'ABC-ITEM',
          itemName: '합성 품목',
          itemTypeCode: 'SEMI_FINISHED',
          baseUomId: 8101,
          defaultProductionLotSize: 100,
        },
      });
    }
    if (path(request).endsWith(':auto-plan'))
      return jsonResponse({
        productionOrderId: 701,
        outcome: 'DRAFT',
        productionPlanId: 501,
        reasons: ['LINE_UNKNOWN', 'PLAN_NOT_CONFIRMED'],
      });
    if (path(request) === '/mdm/uoms') {
      return jsonResponse(page([{ uomId: 8101, uomCode: 'EA', uomName: '개', isActive: true }]));
    }
    if (path(request) === '/mdm/code-values') {
      const group = new URL(request.url).searchParams.get('codeGroupCode');
      return jsonResponse(
        page(
          group === 'ITEM_TYPE'
            ? [{ code: 'SEMI_FINISHED', codeName: '반제품' }]
            : group === 'INSPECTION_SHEET_PLANT'
              ? oaCodes.map((code) => ({ code, codeName: code }))
              : [],
        ),
      );
    }
    if (path(request) === '/mdm/plants') return jsonResponse(page(plants));
    throw new Error(`unexpected request: ${request.method} ${request.url}`);
  };
  return { fetch, requests };
};

const Location = () => {
  const location = useLocation();
  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>;
};

const renderInSession = (
  ui: ReactNode,
  options: Parameters<typeof renderWithProviders>[1],
  scopes: Session['scopes'] = [],
) =>
  renderWithProviders(<SessionProvider>{ui}</SessionProvider>, {
    session: { ...SYNTHETIC_SESSION, scopes },
    ...options,
  });

const render = (
  options: Options,
  route = '/production/production-orders',
  scopes: Session['scopes'] = [],
  multiSelect = true,
) => {
  const harness = stub(options);
  renderInSession(
    <>
      <Routes>
        <Route
          path="/production/production-orders"
          element={<ProductionOrderScreen multiSelect={multiSelect} />}
        />
        <Route path="/production/production-orders/:id" element={<div />} />
      </Routes>
      <Location />
    </>,
    { fetch: harness.fetch, route },
    scopes,
  );
  return harness;
};

const SYN_PLANTS = [
  {
    plantId: 8401,
    plantCode: 'SYN-P1',
    plantName: '합성 공장 가',
    isActive: true,
    businessUnitId: 8301,
  },
  {
    plantId: 8402,
    plantCode: 'SYN-P2',
    plantName: '합성 공장 나',
    isActive: true,
    businessUnitId: 8301,
  },
];

const listQueries = (requests: Request[], size: string) =>
  requests
    .filter((request) => path(request) === '/planning/production-orders')
    .map((request) => new URL(request.url).searchParams)
    .filter((query) => query.get('size') === size);
const listPlantIds = (requests: Request[]) =>
  listQueries(requests, '100').map((query) => query.get('plantId'));
const countPlantIds = (requests: Request[]) =>
  listQueries(requests, '1').map((query) => query.get('plantId'));

describe('작업지시 목록 작업함', () => {
  it('단위는 품목 유형 뒤 자기 열에 두고 생산 오더 수량은 값만 보인다 · 필요한 조치 열은 없다', async () => {
    render({ orders: [REVIEW] });
    const link = await screen.findByRole('link', { name: t.list.openRow('SYN-PO-701') });
    const row = link.closest('tr')!;
    const headers = screen.getAllByRole('columnheader').map(headerText);
    expect(headers.slice(headers.indexOf(t.list.columns.itemCode))).toEqual(
      expect.arrayContaining([
        t.list.columns.itemCode,
        messages.common.itemSpec,
        t.list.columns.itemType,
        t.list.columns.uom,
        '생산 오더 수량',
      ]),
    );
    expect(headers).not.toContain(t.list.columns.itemName);
    expect(headers.indexOf(t.list.columns.uom)).toBe(headers.indexOf(t.list.columns.itemType) + 1);
    expect(headers).not.toContain('필요한 조치');
    expect(within(row).getByText('EA', { exact: true })).toBeVisible();
    expect(within(row).getByText('500', { exact: true }).closest('td')).toHaveAttribute(
      'data-align',
      'end',
    );
    expect(within(row).queryByText('500 EA')).toBeNull();
    expect(within(row).queryByText(t.reasons.BOM_MISSING)).toBeNull();
  });

  it('편성 수량은 편성 완료와 편성 중을 더한 한 열이다 — 생산 오더 = 편성 + 남은', async () => {
    render({
      orders: [{ ...REVIEW, confirmedPlanQty: 200, draftPlanQty: 100, remainingQty: 200 }],
    });
    const link = await screen.findByRole('link', { name: t.list.openRow('SYN-PO-701') });
    const row = link.closest('tr')!;
    const headers = screen.getAllByRole('columnheader').map(headerText);
    expect(headers).toContain(t.list.columns.planQty);
    expect(headers).not.toContain('편성 중 수량');
    expect(headers).not.toContain('편성 완료 수량');
    const cells = within(row).getAllByRole('cell');
    const at = (name: string) => cells[headers.indexOf(name)]?.textContent;
    expect(at('생산 오더 수량')).toBe('500');
    expect(at(t.list.columns.planQty)).toBe('300');
    expect(at(t.list.columns.remainingQty)).toBe('200');
  });

  it('새 수량을 보내지 않는 서버에서는 만든 수량과 만들 예정 열을 두지 않는다', async () => {
    render({ orders: [{ ...REVIEW, confirmedPlanQty: 200, remainingQty: 300 }] });
    await screen.findByRole('link', { name: t.list.openRow('SYN-PO-701') });
    const headers = screen.getAllByRole('columnheader').map(headerText);
    expect(headers).toContain('남은 수량');
    expect(headers).not.toContain('만든 수량');
    expect(headers).not.toContain('만들 예정');
  });

  it('기본 조건은 「전체」이고 처리 상태를 목록에 보인다(C-17)', async () => {
    const { requests } = render({ orders: [REVIEW, DONE_BLOCKED, DONE_READY] });

    const link = await screen.findByRole('link', { name: t.list.openRow('SYN-PO-701') });
    expect(within(link.closest('tr')!).getByText(t.status.ACTION_REQUIRED)).toBeVisible();
    expect(await screen.findByRole('link', { name: t.list.openRow('SYN-PO-703') })).toBeVisible();
    const queries = requests
      .filter((request) => path(request) === '/planning/production-orders')
      .map((request) => new URL(request.url).searchParams);
    const list = queries.find((query) => query.get('size') === '100');
    expect(list?.get('worklistState')).toBeNull();
    expect(list?.has('autoPlanStatus')).toBe(false);
    const counts = queries.filter((query) => query.get('size') === '1');
    expect(counts.map((query) => query.get('worklistState')).sort()).toEqual([
      'ACTION_REQUIRED',
      'BEFORE_PLAN',
      'CANCELLED',
      'RELEASED',
      'RELEASE_PENDING',
      null,
    ]);
    expect(requests.some((request) => path(request) === '/production/work-orders')).toBe(false);
  });

  it.each(['BEFORE_PLAN', 'RELEASED', 'CANCELLED'] as const)(
    '새 상태 %s로 전환하고 검색 조건을 건수 조회에도 유지한다',
    async (state) => {
      const user = userEvent.setup();
      const { requests } = render(
        { orders: [REVIEW, order(731, 'SYN-PO-731', null, 0, state)] },
        '/production/production-orders?q=SYN&plannedFrom=2026-10-01&plannedTo=2026-10-31',
      );
      const select = screen.getByLabelText(t.filters.state);
      await user.click(select);
      await user.click(
        await screen.findByRole('option', { name: new RegExp(`^${t.status[state]}`) }),
      );
      expect(screen.getByTestId('location')).not.toHaveTextContent(`state=${state}`);
      await user.click(screen.getByRole('button', { name: messages.common.search }));
      await waitFor(() =>
        expect(
          requests.some((request) => {
            const query = new URL(request.url).searchParams;
            return (
              path(request) === '/planning/production-orders' &&
              query.get('size') === '100' &&
              query.get('worklistState') === state &&
              query.get('q') === 'SYN'
            );
          }),
        ).toBe(true),
      );
      const counts = requests.filter(
        (request) =>
          path(request) === '/planning/production-orders' &&
          new URL(request.url).searchParams.get('size') === '1',
      );
      expect(counts.length).toBeGreaterThanOrEqual(6);
      for (const request of counts) {
        const query = new URL(request.url).searchParams;
        expect(query.get('q')).toBe('SYN');
        expect(query.get('plannedStartDateFrom')).toBe('2026-10-01');
        expect(query.get('plannedStartDateTo')).toBe('2026-10-31');
      }

      await waitFor(() => expect(select).toHaveTextContent(new RegExp(`^${t.status[state]}`)));
      await user.click(screen.getByRole('button', { name: messages.common.reset }));
      await waitFor(() =>
        expect(screen.getByTestId('location')).toHaveTextContent(
          /^\/production\/production-orders$/,
        ),
      );
    },
  );

  it('옛 주소 ?autoPlan=DONE은 「배포 대기」 조건으로 연다', async () => {
    const { requests } = render(
      { orders: [REVIEW, DONE_READY] },
      '/production/production-orders?autoPlan=DONE',
    );

    await screen.findByRole('link', { name: t.list.openRow('SYN-PO-703') });
    expect(screen.queryByRole('link', { name: t.list.openRow('SYN-PO-701') })).toBeNull();
    await waitFor(() =>
      expect(screen.getByLabelText(t.filters.state)).toHaveTextContent(
        new RegExp(`^${t.status.RELEASE_PENDING}`),
      ),
    );
    const list = requests.find(
      (request) =>
        path(request) === '/planning/production-orders' &&
        new URL(request.url).searchParams.get('size') === '100',
    );
    expect(new URL(list?.url ?? 'http://x').searchParams.get('worklistState')).toBe(
      'RELEASE_PENDING',
    );
  });

  it('위 줄 사업부(OA)의 공장 것만 조회한다 — 부품 공장 계획은 섞이지 않는다', async () => {
    const { requests } = render(
      { orders: [{ ...REVIEW, plantId: 8401 }], plants: SYN_PLANTS, oaCodes: ['SYN-P1'] },
      '/production/production-orders',
    );

    await screen.findByRole('link', { name: t.list.openRow('SYN-PO-701') });
    expect(listPlantIds(requests)).toEqual(expect.arrayContaining(['8401']));
    expect(listPlantIds(requests).every((id) => id === '8401')).toBe(true);
    expect(countPlantIds(requests).every((id) => id === '8401')).toBe(true);
    expect(screen.getByTestId('location')).not.toHaveTextContent('plant=');
  });

  it('범위 안 공장이 하나면 그 공장으로 정해지고 공장 칸 · 공장 열 · 주소 값은 없다', async () => {
    const { requests } = render(
      { orders: [{ ...REVIEW, plantId: 8401 }], plants: SYN_PLANTS },
      '/production/production-orders',
      [{ businessUnitId: 8301, plantId: 8401 }],
    );

    await screen.findByRole('link', { name: t.list.openRow('SYN-PO-701') });
    expect(screen.queryByLabelText(t.filters.plant)).toBeNull();
    expect(screen.queryByRole('columnheader', { name: '공장' })).toBeNull();
    expect(screen.getByTestId('location')).not.toHaveTextContent('plant=');
    expect(screen.queryByText(t.filters.plantChip('합성 공장 가'))).toBeNull();
    expect(
      within(screen.getByRole('region', { name: t.filters.pane })).queryByRole('button', {
        name: messages.common.reset,
      }),
    ).toBeNull();
    await waitFor(() => expect(listPlantIds(requests).at(-1)).toBe('8401'));
    expect(countPlantIds(requests).slice(-3)).toEqual(['8401', '8401', '8401']);
  });

  it('일괄 배포 중에 다른 화면으로 갔다 돌아와도 결과가 남는다', async () => {
    const user = userEvent.setup();
    const harness = stub({ orders: [DONE_READY] });
    const Toggle = () => {
      const [shown, setShown] = useState(true);
      return (
        <>
          <button type="button" onClick={() => setShown((value) => !value)}>
            화면 전환
          </button>
          {shown && <ProductionOrderScreen multiSelect />}
        </>
      );
    };
    renderInSession(<Toggle />, {
      fetch: harness.fetch,
      route: '/production/production-orders?state=RELEASE_PENDING',
    });

    const ready = await screen.findByRole('link', { name: t.list.openRow('SYN-PO-703') });
    await user.click(within(ready.closest('tr')!).getByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: t.bulk.release }));
    const dialog = screen.getByRole('dialog', { name: t.bulk.releaseDialog.title });
    await within(dialog).findByText(t.bulk.releaseDialog.forecast(1, 0, 0, 1));
    await waitFor(() =>
      expect(
        within(dialog).getByRole('button', { name: t.bulk.releaseDialog.confirm }),
      ).toBeEnabled(),
    );
    await user.click(within(dialog).getByRole('button', { name: t.bulk.releaseDialog.confirm }));
    await user.click(screen.getByRole('button', { name: '화면 전환' }));
    await waitFor(() => expect(harness.requests.some((r) => /:release$/.test(r.url))).toBe(true));
    await user.click(screen.getByRole('button', { name: '화면 전환' }));

    expect(await screen.findByRole('region', { name: t.bulk.resultTitle.release })).toBeVisible();
  });
});
