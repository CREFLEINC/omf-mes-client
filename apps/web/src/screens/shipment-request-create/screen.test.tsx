import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { SessionProvider, type Session } from '../../patterns/session';
import { SYNTHETIC_SESSION } from '../../test/session-harness';
import { pickDate } from '../../test/date-picker';
import {
  businessUnitFixtures,
  itemFixtures,
  plantFixtures,
  warehouseFixtures,
  partnerFixtures,
  salesOrderDetailFixture,
  salesOrderListFixtures,
  uomFixtures,
} from './fixtures';
import { ShipmentRequestCreateScreen } from './screen';

const t = messages.shipmentRequestCreate;

const LIST_PATH = '/logistics/sales-orders';
const DETAIL_PATH = '/logistics/sales-orders/8101';
const PARTNERS_PATH = '/mdm/partners';
const ITEMS_PATH = '/mdm/items';
const UOMS_PATH = '/mdm/uoms';
const BALANCES_PATH = '/inventory/balances';
const CODE_VALUES_PATH = '/mdm/code-values';

const itemTypeFixtures = [
  { code: 'FINISHED', codeName: '제품' },
  { code: 'RAW_MATERIAL', codeName: '원자재' },
];

const ROUTE = '/shipment/shipment-request-create';

const ONE_BU_SESSION: Session = { ...SYNTHETIC_SESSION, scopes: [{ businessUnitId: 7001 }] };

const renderScreen = (
  options: { fetch: ReturnType<typeof createStubFetch>; route?: string },
  session: Session = ONE_BU_SESSION,
) =>
  renderWithProviders(
    <SessionProvider>
      <ShipmentRequestCreateScreen />
    </SessionProvider>,
    { ...options, route: options.route ?? ROUTE, session },
  );

const isGet = (request: Request, pathname: string): boolean =>
  request.method === 'GET' && new URL(request.url).pathname === pathname;

const listBody = (items: unknown[]) => ({
  items,
  page: { page: 1, size: 50, total: items.length },
});

const READINESS_PATH = '/quality/inspection-plans:readiness';

const readinessRoute = (readinessCode: 'READY' | 'MISSING', seen?: URL[]): StubRoute => ({
  match: (request) => isGet(request, READINESS_PATH),
  respond: (request) => {
    const url = new URL(request.url);

    seen?.push(url);

    return jsonResponse({
      items: (url.searchParams.get('itemIds') ?? '')
        .split(',')
        .filter((id) => id !== '')
        .map((id) => ({ itemId: Number(id), readinessCode })),
    });
  },
});

const baseRoutes = (): StubRoute[] => [
  {
    match: (request) => isGet(request, '/mdm/business-units'),
    respond: () => jsonResponse(listBody(businessUnitFixtures)),
  },
  {
    match: (request) => isGet(request, '/mdm/plants'),
    respond: () => jsonResponse(listBody(plantFixtures)),
  },
  {
    match: (request) => isGet(request, '/mdm/warehouses'),
    respond: () => jsonResponse(listBody(warehouseFixtures)),
  },
  {
    match: (request) => isGet(request, LIST_PATH),
    respond: () => jsonResponse(listBody(salesOrderListFixtures)),
  },
  {
    match: (request) => isGet(request, DETAIL_PATH),
    respond: () => jsonResponse(salesOrderDetailFixture),
  },
  {
    match: (request) => isGet(request, PARTNERS_PATH),
    respond: () => jsonResponse(listBody(partnerFixtures)),
  },
  {
    match: (request) => isGet(request, ITEMS_PATH),
    respond: (request) => {
      const term = new URL(request.url).searchParams.get('q');

      return jsonResponse(
        listBody(
          term === null
            ? itemFixtures
            : itemFixtures.filter(
                (item) => item.itemCode.includes(term) || item.itemName.includes(term),
              ),
        ),
      );
    },
  },
  {
    match: (request) =>
      request.method === 'GET' && /^\/mdm\/items\/\d+$/u.test(new URL(request.url).pathname),
    respond: (request) => {
      const itemId = Number(new URL(request.url).pathname.split('/').at(-1));
      const found = itemFixtures.find((item) => item.itemId === itemId);

      return found === undefined
        ? jsonResponse({ message: '없는 품목' }, { status: 404 })
        : jsonResponse({ item: found, editability: {} });
    },
  },
  {
    match: (request) => isGet(request, CODE_VALUES_PATH),
    respond: () => jsonResponse(listBody(itemTypeFixtures)),
  },
  {
    match: (request) => isGet(request, UOMS_PATH),
    respond: () => jsonResponse(listBody(uomFixtures)),
  },
  readinessRoute('READY'),
  {
    match: (request) => isGet(request, BALANCES_PATH),
    respond: (request) => {
      const itemId = Number(new URL(request.url).searchParams.get('itemId'));

      return jsonResponse(listBody([{ itemId, availableQty: 60, ownershipTypeCode: 'OWNED' }]));
    },
  },
];

const selectRowItem = async (
  user: ReturnType<typeof userEvent.setup>,
  rowIndex: number,
  code: string,
): Promise<void> => {
  await user.click(screen.getByRole('combobox', { name: t.lineTable.itemLabel(rowIndex) }));
  await user.click(await screen.findByRole('option', { name: new RegExp(`^${code} · `, 'u') }));
};

describe('ShipmentRequestCreateScreen — 좌측 목록(완료 조건 C1)', () => {
  it('조회를 누르면 조건이 실린 요청을 다시 보낸다', async () => {
    const requests: URL[] = [];
    const routes = baseRoutes();
    const fetch = createStubFetch(
      routes.map((route) => ({
        ...route,
        respond: (request) => {
          if (isGet(request, LIST_PATH)) requests.push(new URL(request.url));

          return route.respond(request);
        },
      })),
    );

    const user = userEvent.setup();

    renderScreen({ fetch });
    await screen.findByText('SAMPLE-SO-0001');

    await user.click(screen.getByRole('checkbox', { name: t.filters.unassignedOnly }));
    await user.click(screen.getByRole('button', { name: t.filters.search }));

    await waitFor(() => {
      expect(requests.some((url) => url.searchParams.get('unassignedOnly') === 'true')).toBe(true);
    });
  });

  it('처음에는 취소된 S/O 를 빼고 부르고, 취소 포함을 켜면 빼지 않는다', async () => {
    const requests: URL[] = [];
    const routes = baseRoutes();
    const fetch = createStubFetch(
      routes.map((route) => ({
        ...route,
        respond: (request) => {
          if (isGet(request, LIST_PATH)) requests.push(new URL(request.url));

          return route.respond(request);
        },
      })),
    );

    const user = userEvent.setup();

    renderScreen({ fetch });
    await screen.findByText('SAMPLE-SO-0001');

    expect(requests[0]?.searchParams.get('excludeCancelled')).toBe('true');

    await user.click(screen.getByRole('checkbox', { name: t.filters.includeCancelled }));
    await user.click(screen.getByRole('button', { name: t.filters.search }));

    await waitFor(() => {
      expect(requests.at(-1)?.searchParams.has('excludeCancelled')).toBe(false);
    });
  });
});

describe('ShipmentRequestCreateScreen — 배정 수량 검증(완료 조건 C4)', () => {
  it('배정 수량이 요청 수량을 넘으면 인라인 오류로 막힌다', async () => {
    const user = userEvent.setup();

    renderScreen({ fetch: createStubFetch(baseRoutes()) });

    await user.click(await screen.findByRole('button', { name: t.actions.startStandalone }));

    await selectRowItem(user, 1, 'SAMPLE-ITEM-01');

    const requestedInput = screen.getByLabelText(t.lineTable.requestedQtyLabel(1));

    await user.type(requestedInput, '10');

    const allocatedInput = screen.getByLabelText(t.lineTable.allocatedQtyLabel(1));

    await user.type(allocatedInput, '11');

    expect(await screen.findByText(t.errors.allocatedQtyOverRequested(10))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.dialog.submit })).toBeDisabled();
  });
});

describe('ShipmentRequestCreateScreen — 사업부·출고 창고(피처 012)', () => {
  const openOrder = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(
      await screen.findByRole('button', { name: t.table.selectRow('SAMPLE-SO-0001') }),
    );
    await screen.findByRole('region', { name: t.panes.lines });
  };

  const chooseWarehouse = async (
    user: ReturnType<typeof userEvent.setup>,
    rowIndex: number,
    label: string,
  ) => {
    await user.click(screen.getByRole('combobox', { name: t.lineTable.warehouseLabel(rowIndex) }));
    await user.click(await screen.findByRole('option', { name: label }));
  };

  const reasonText = (): string =>
    screen.getByRole('button', { name: t.actions.submit }).getAttribute('aria-describedby') === null
      ? ''
      : (document.getElementById(
          screen.getByRole('button', { name: t.actions.submit }).getAttribute('aria-describedby')!,
        )?.textContent ?? '');

  it('FR-006a 가용 수량은 고른 창고로 묻는다(warehouseId)', async () => {
    const user = userEvent.setup();
    const balanceQueries: URLSearchParams[] = [];
    const fetch = createStubFetch(
      baseRoutes().map((route) => ({
        ...route,
        respond: (request: Request) => {
          if (isGet(request, BALANCES_PATH)) balanceQueries.push(new URL(request.url).searchParams);

          return route.respond(request);
        },
      })),
    );

    renderScreen({ fetch });
    await openOrder(user);
    await screen.findByText('합성 사업부 X');

    expect(balanceQueries).toHaveLength(0);

    await chooseWarehouse(user, 1, 'SAMPLE-WH-9102 · 합성 창고 B');

    await waitFor(() => {
      expect(balanceQueries.some((query) => query.get('warehouseId') === '9102')).toBe(true);
    });
  });
});

describe('ShipmentRequestCreateScreen — ERP S/O 없이 생성 팝업(#360)', () => {
  const openStandalone = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(await screen.findByRole('button', { name: t.actions.startStandalone }));

    return within(await screen.findByRole('dialog', { name: t.dialog.standaloneTitle }));
  };

  const choose = async (
    user: ReturnType<typeof userEvent.setup>,
    combobox: HTMLElement,
    label: string,
  ) => {
    await user.click(combobox);
    await user.click(await screen.findByRole('option', { name: label }));
  };

  it('다 채워 편성하면 종전과 같은 본문을 보내고, 팝업을 닫고 결과를 알림으로 낸다', async () => {
    const user = userEvent.setup();
    const bodies: unknown[] = [];
    const fetch = createStubFetch([
      {
        match: (request) =>
          request.method === 'POST' &&
          new URL(request.url).pathname === '/logistics/shipment-requests',
        respond: async (request) => {
          bodies.push(await request.json());

          return jsonResponse(
            {
              shipmentRequestId: 1,
              shipmentRequestNo: 'SAMPLE-SR-0001',
              statusCode: 'CREATED',
              lines: [{}],
            },
            { status: 201 },
          );
        },
      },
      ...baseRoutes(),
    ]);

    renderScreen({ fetch });
    const dialog = await openStandalone(user);

    await dialog.findByRole('combobox', { name: new RegExp(t.fields.businessUnit, 'u') });
    await choose(
      user,
      dialog.getByRole('combobox', { name: new RegExp(t.fields.customer, 'u') }),
      'SAMPLE-CUST-01 · 합성 고객 가',
    );
    await choose(
      user,
      dialog.getByRole('combobox', { name: new RegExp(t.fields.shipToPartner, 'u') }),
      'SAMPLE-SHIP-01 · 합성 납품처 가',
    );
    await pickDate(user, dialog.getByLabelText(t.dialog.requestedShipDate), '2026-12-01');

    await selectRowItem(user, 1, 'SAMPLE-ITEM-01');
    await user.type(dialog.getByLabelText(t.lineTable.requestedQtyLabel(1)), '10');
    await user.type(dialog.getByLabelText(t.lineTable.allocatedQtyLabel(1)), '7');
    await choose(
      user,
      dialog.getByRole('combobox', { name: t.lineTable.warehouseLabel(1) }),
      'SAMPLE-WH-9101 · 합성 창고 A',
    );

    await user.click(dialog.getByRole('button', { name: t.dialog.submit }));

    await waitFor(() => {
      expect(bodies).toHaveLength(1);
    });
    expect(bodies[0]).toEqual({
      salesOrderId: null,
      businessUnitId: 7001,
      customerId: 8201,
      shipToPartnerId: 8211,
      requestedShipDate: '2026-12-01',
      lines: [
        {
          itemId: 8301,
          requestedQty: 10,
          allocatedQty: 7,
          uomId: 8401,
          warehouseId: 9101,
          shippingInspectionRequired: true,
        },
      ],
    });

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: t.dialog.standaloneTitle })).toBeNull();
    });
    expect(await screen.findByText(t.dialog.resultTitle)).toBeInTheDocument();
    expect(
      screen.getByText(`${t.result.shipmentRequestNo('SAMPLE-SR-0001')}, ${t.result.lineCount(1)}`),
    ).toBeInTheDocument();
  });
});

describe('ShipmentRequestCreateScreen — OQC 검사 생략 안내(2026-12-09)', () => {
  const POST_PATH = '/logistics/shipment-requests';

  const postRoute = (bodies: unknown[]): StubRoute => ({
    match: (request) => request.method === 'POST' && new URL(request.url).pathname === POST_PATH,
    respond: async (request) => {
      bodies.push(await request.json());

      return jsonResponse(
        {
          shipmentRequestId: 1,
          shipmentRequestNo: 'SAMPLE-SR-0001',
          statusCode: 'CREATED',
          lines: [{}],
        },
        { status: 201 },
      );
    },
  });

  const fillOrder = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(
      await screen.findByRole('button', { name: t.table.selectRow('SAMPLE-SO-0001') }),
    );
    await screen.findByRole('region', { name: t.panes.lines });
    await screen.findByText('합성 사업부 X');
    await user.click(screen.getByRole('combobox', { name: t.lineTable.warehouseLabel(1) }));
    await user.click(await screen.findByRole('option', { name: 'SAMPLE-WH-9101 · 합성 창고 A' }));
    await pickDate(
      user,
      screen.getByLabelText(new RegExp(t.dialog.requestedShipDate, 'u')),
      '2026-12-10',
    );
  };

  it('출하 요청일로 묻는다 — 품목은 쉼표로 이어 OQC 로', async () => {
    const user = userEvent.setup();
    const seen: URL[] = [];

    renderScreen({ fetch: createStubFetch([readinessRoute('READY', seen), ...baseRoutes()]) });
    await fillOrder(user);

    await waitFor(() => {
      expect(seen.some((url) => url.searchParams.get('effectiveDate') === '2026-12-10')).toBe(true);
    });
    const last = seen.at(-1)!;

    expect(last.searchParams.get('inspectionTypeCode')).toBe('OQC');
    expect(last.searchParams.get('itemIds')).toBe('8301');
  });

  it('편성을 누르면 생략될 품목을 확인받는다 — [취소]면 보내지 않고, [생략하고 편성]이면 보낸다', async () => {
    const user = userEvent.setup();
    const bodies: unknown[] = [];

    renderScreen({
      fetch: createStubFetch([readinessRoute('MISSING'), postRoute(bodies), ...baseRoutes()]),
    });
    await fillOrder(user);
    await user.click(screen.getByRole('checkbox', { name: t.lineTable.inspectionLabel(1) }));
    await screen.findByText(t.lineTable.inspectionPlanMissing);

    await user.click(screen.getByRole('button', { name: t.actions.submit }));

    let confirm = within(await screen.findByRole('dialog', { name: t.inspectionSkip.title }));

    expect(confirm.getByText('SAMPLE-ITEM-01')).toBeInTheDocument();
    expect(confirm.getByText('합성 품목 가')).toBeInTheDocument();
    expect(confirm.getByText('80 SAMPLE-UOM-EA')).toBeInTheDocument();
    expect(confirm.getByText(t.inspectionSkip.note)).toBeInTheDocument();

    await user.click(confirm.getByRole('button', { name: t.inspectionSkip.cancel }));
    expect(screen.queryByRole('dialog', { name: t.inspectionSkip.title })).toBeNull();
    expect(bodies).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: t.actions.submit }));
    confirm = within(await screen.findByRole('dialog', { name: t.inspectionSkip.title }));
    await user.click(confirm.getByRole('button', { name: t.inspectionSkip.confirm }));

    await waitFor(() => {
      expect(bodies).toHaveLength(1);
    });
    expect(bodies[0]).toMatchObject({
      lines: [{ itemId: 8301, allocatedQty: 80, shippingInspectionRequired: true }],
    });
  });

  it('기준이 있으면 「검사」가 켜진 채로 표시도 확인 창도 없이 곧바로 보낸다(#496)', async () => {
    const user = userEvent.setup();
    const bodies: unknown[] = [];

    renderScreen({
      fetch: createStubFetch([readinessRoute('READY'), postRoute(bodies), ...baseRoutes()]),
    });
    await fillOrder(user);
    await waitFor(() => {
      expect(screen.getByRole('checkbox', { name: t.lineTable.inspectionLabel(1) })).toHaveProperty(
        'checked',
        true,
      );
    });
    await user.click(screen.getByRole('button', { name: t.actions.submit }));

    await waitFor(() => {
      expect(bodies).toHaveLength(1);
    });
    expect(bodies[0]).toMatchObject({ lines: [{ shippingInspectionRequired: true }] });
    expect(screen.queryByRole('dialog', { name: t.inspectionSkip.title })).toBeNull();
    expect(screen.queryByText(t.lineTable.inspectionPlanMissing)).toBeNull();
  });

  it('기준이 있는 줄의 「검사」를 끄면 확인 창을 띄우고, 동의하면 끄고 편성한다(#496)', async () => {
    const user = userEvent.setup();
    const bodies: unknown[] = [];

    renderScreen({
      fetch: createStubFetch([readinessRoute('READY'), postRoute(bodies), ...baseRoutes()]),
    });
    await fillOrder(user);
    const box = (): HTMLElement =>
      screen.getByRole('checkbox', { name: t.lineTable.inspectionLabel(1) });
    await waitFor(() => {
      expect(box()).toHaveProperty('checked', true);
    });

    await user.click(box());
    let confirm = within(await screen.findByRole('dialog', { name: t.inspectionOff.title }));
    await user.click(confirm.getByRole('button', { name: t.inspectionOff.cancel }));
    expect(screen.queryByRole('dialog', { name: t.inspectionOff.title })).toBeNull();
    expect(box()).toHaveProperty('checked', true);

    await user.click(box());
    confirm = within(await screen.findByRole('dialog', { name: t.inspectionOff.title }));
    await user.click(confirm.getByRole('button', { name: t.inspectionOff.confirm }));
    expect(box()).toHaveProperty('checked', false);

    await pickDate(
      user,
      screen.getByLabelText(new RegExp(t.dialog.requestedShipDate, 'u')),
      '2026-12-11',
    );
    expect(box()).toHaveProperty('checked', false);

    await user.click(screen.getByRole('button', { name: t.actions.submit }));
    await waitFor(() => {
      expect(bodies).toHaveLength(1);
    });
    expect(bodies[0]).toMatchObject({ lines: [{ shippingInspectionRequired: false }] });
  });

  it('기준을 묻지 못하면(서버가 아직 이 조회를 모르는 등) 「검사」를 켠 채로 보이고 확인 없이 보낸다', async () => {
    const user = userEvent.setup();
    const bodies: unknown[] = [];
    const failing: StubRoute = {
      match: (request) => isGet(request, READINESS_PATH),
      respond: () => jsonResponse({ message: '없는 경로' }, { status: 404 }),
    };

    renderScreen({ fetch: createStubFetch([failing, postRoute(bodies), ...baseRoutes()]) });
    await fillOrder(user);
    const box = screen.getByRole('checkbox', { name: t.lineTable.inspectionLabel(1) });
    await waitFor(() => {
      expect(box).toHaveProperty('checked', true);
    });

    await user.click(box);
    expect(screen.queryByRole('dialog', { name: t.inspectionOff.title })).toBeNull();
    expect(box).toHaveProperty('checked', false);
    await user.click(box);

    await user.click(screen.getByRole('button', { name: t.actions.submit }));

    await waitFor(() => {
      expect(bodies).toHaveLength(1);
    });
    expect(bodies[0]).toMatchObject({ lines: [{ shippingInspectionRequired: true }] });
    expect(screen.queryByRole('dialog', { name: t.inspectionSkip.title })).toBeNull();
  });

  it('편성한 S/O 를 다시 고르면 새로 받은 남은 수량으로 연다 — 다 편성했으면 같은 수량으로 또 만들 수 없다(12-10)', async () => {
    const user = userEvent.setup();
    const bodies: unknown[] = [];
    const detailRoute: StubRoute = {
      match: (request) => isGet(request, DETAIL_PATH),
      respond: () =>
        jsonResponse({
          ...salesOrderDetailFixture,
          lines: (salesOrderDetailFixture.lines ?? []).map((line) =>
            line.salesOrderLineId === 8601 && bodies.length > 0
              ? { ...line, assignedQty: line.orderedQty }
              : line,
          ),
        }),
    };

    const { queryClient } = renderScreen({
      fetch: createStubFetch([detailRoute, postRoute(bodies), ...baseRoutes()]),
    });

    queryClient.setDefaultOptions({
      ...queryClient.getDefaultOptions(),
      queries: { ...queryClient.getDefaultOptions().queries, staleTime: 30_000 },
    });
    await fillOrder(user);
    await user.click(screen.getByRole('button', { name: t.actions.submit }));
    await waitFor(() => {
      expect(bodies).toHaveLength(1);
    });
    expect(await screen.findByText(t.result.title)).toBeInTheDocument();

    const row = screen.getByRole('button', { name: t.table.selectRow('SAMPLE-SO-0001') });
    await user.click(row);
    await user.click(row);

    expect(await screen.findByText(t.blocked.noRemaining)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.actions.submit })).toBeNull();
    expect(bodies).toHaveLength(1);
  });
});
