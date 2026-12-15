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
const TWO_BU_SESSION: Session = {
  ...SYNTHETIC_SESSION,
  scopes: [{ businessUnitId: 7001 }, { businessUnitId: 7002 }],
};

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

const tp = messages.itemPicker;

const selectRowItem = async (
  user: ReturnType<typeof userEvent.setup>,
  rowIndex: number,
  code: string,
): Promise<void> => {
  await user.click(screen.getByRole('combobox', { name: t.lineTable.itemLabel(rowIndex) }));
  await user.click(await screen.findByRole('option', { name: new RegExp(`^${code} · `, 'u') }));
};

describe('ShipmentRequestCreateScreen — 좌측 목록(완료 조건 C1)', () => {
  it('목록을 불러와 표에 낸다', async () => {
    renderScreen({ fetch: createStubFetch(baseRoutes()) });

    expect(await screen.findByText('SAMPLE-SO-0001')).toBeInTheDocument();
    expect(screen.getByText('SAMPLE-SO-0002')).toBeInTheDocument();
  });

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

describe('ShipmentRequestCreateScreen — 지시서 경유(완료 조건 C2)', () => {
  it('지시서를 고르면 고객·납품처가 잠기고 잔여 라인이 채워진다', async () => {
    const user = userEvent.setup();

    renderScreen({ fetch: createStubFetch(baseRoutes()) });

    await user.click(
      await screen.findByRole('button', { name: t.table.selectRow('SAMPLE-SO-0001') }),
    );

    const headerPane = await screen.findByRole('region', { name: t.panes.header });
    const linesPane = await screen.findByRole('region', { name: t.panes.lines });

    expect(within(headerPane).getByText('SAMPLE-CUST-01 · 합성 고객 가')).toBeInTheDocument();
    expect(within(headerPane).getByText('SAMPLE-SHIP-01 · 합성 납품처 가')).toBeInTheDocument();
    expect(within(headerPane).queryByRole('combobox', { name: /고객/ })).not.toBeInTheDocument();

    expect(await within(linesPane).findByText('합성 품목 가')).toBeInTheDocument();
    expect(within(linesPane).queryByText('합성 품목 나')).not.toBeInTheDocument();
  });

  it('고른 지시서를 한 번 더 누르면 선택이 풀리고 빈 안내로 돌아간다', async () => {
    const user = userEvent.setup();

    renderScreen({ fetch: createStubFetch(baseRoutes()) });

    const row = await screen.findByRole('button', { name: t.table.selectRow('SAMPLE-SO-0001') });
    await user.click(row);
    await screen.findByRole('region', { name: t.panes.header });
    expect(row).toHaveAttribute('aria-current', 'true');

    await user.click(row);
    expect(row).not.toHaveAttribute('aria-current', 'true');
    expect(screen.queryByRole('region', { name: t.panes.header })).toBeNull();
  });
});

describe('ShipmentRequestCreateScreen — 단독 생성(완료 조건 C3)', () => {
  it('단독 생성을 시작하면 고객·납품처가 선택칸이고 라인을 추가·삭제할 수 있다', async () => {
    const user = userEvent.setup();

    renderScreen({ fetch: createStubFetch(baseRoutes()) });

    await user.click(await screen.findByRole('button', { name: t.actions.startStandalone }));

    const headerPane = await screen.findByRole('region', { name: t.panes.header });

    expect(within(headerPane).getByRole('combobox', { name: /고객/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.dialog.removeLine })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: t.dialog.addLine }));
    expect(screen.queryByRole('dialog', { name: tp.title })).not.toBeInTheDocument();

    const removeButtons = screen.getAllByRole('button', { name: t.dialog.removeLine });

    expect(removeButtons).toHaveLength(2);
    expect(removeButtons[0]).toBeEnabled();
    expect(removeButtons[1]).toBeEnabled();

    await user.click(removeButtons[1]!);

    expect(screen.getAllByRole('button', { name: t.dialog.removeLine })).toHaveLength(1);
  });

  it('아직 안 채운 줄에 붉은 문구를 띄우지 않되 편성은 막는다', async () => {
    const user = userEvent.setup();

    renderScreen({ fetch: createStubFetch(baseRoutes()) });

    await user.click(await screen.findByRole('button', { name: t.actions.startStandalone }));
    await screen.findByRole('region', { name: t.dialog.lines });

    expect(screen.queryByText('품목을 선택하세요.')).not.toBeInTheDocument();
    expect(screen.queryByText('요청 수량을 입력하세요.')).not.toBeInTheDocument();

    expect(screen.getByRole('button', { name: t.dialog.submit })).toBeDisabled();
  });

  it('잘못 친 값은 그 자리에서 짚는다', async () => {
    const user = userEvent.setup();

    renderScreen({ fetch: createStubFetch(baseRoutes()) });

    await user.click(await screen.findByRole('button', { name: t.actions.startStandalone }));
    await user.type(screen.getByLabelText(t.lineTable.requestedQtyLabel(1)), '0');

    expect(await screen.findByText(t.errors.requestedQtyNotPositive)).toBeInTheDocument();
  });

  it('품목 추가로 붙은 빈 줄에서 품목을 고르면 기준 단위가 채워진다', async () => {
    const user = userEvent.setup();

    renderScreen({ fetch: createStubFetch(baseRoutes()) });

    await user.click(await screen.findByRole('button', { name: t.actions.startStandalone }));
    await user.click(screen.getByRole('button', { name: t.dialog.addLine }));
    await selectRowItem(user, 2, 'SAMPLE-ITEM-01');

    expect(await screen.findAllByRole('button', { name: t.dialog.removeLine })).toHaveLength(2);
    expect(
      await screen.findByRole('combobox', { name: t.lineTable.itemLabel(2) }),
    ).toHaveTextContent('SAMPLE-ITEM-01 · 합성 품목 가');
    expect(screen.getAllByRole('combobox', { name: t.lineTable.uomLabel(2) })[0]).toHaveTextContent(
      /개/u,
    );
  });

  it('품목 선택칸에서 고르면 그 줄의 품목을 바꾼다', async () => {
    const user = userEvent.setup();

    renderScreen({ fetch: createStubFetch(baseRoutes()) });

    await user.click(await screen.findByRole('button', { name: t.actions.startStandalone }));
    await selectRowItem(user, 1, 'SAMPLE-ITEM-01');

    expect(
      await screen.findByRole('combobox', { name: t.lineTable.itemLabel(1) }),
    ).toHaveTextContent('SAMPLE-ITEM-01 · 합성 품목 가');

    await selectRowItem(user, 1, 'SAMPLE-ITEM-02');

    expect(screen.getAllByRole('button', { name: t.dialog.removeLine })).toHaveLength(1);
    expect(screen.getByRole('combobox', { name: t.lineTable.itemLabel(1) })).toHaveTextContent(
      'SAMPLE-ITEM-02 · 합성 품목 나',
    );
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

describe('ShipmentRequestCreateScreen — 지시서 가져오기(완료 조건 C7)', () => {
  it('쓸 수 없는 「지시서 가져오기」 단추를 세우지 않는다', async () => {
    renderScreen({ fetch: createStubFetch(baseRoutes()) });

    expect(await screen.findByRole('region', { name: t.title })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '지시서 가져오기' })).toBeNull();
    expect(screen.getByRole('button', { name: t.actions.startStandalone })).toBeInTheDocument();
    expect(t.actions.startStandalone).toBe('ERP S/O 없이 생성');
    expect(screen.queryByRole('button', { name: /가져오기|Import/i })).not.toBeInTheDocument();
    expect(t.title).toBe('출하작업지시 생성');
  });
});

describe('ShipmentRequestCreateScreen — 시간대 입력란 없음(완료 조건 C8)', () => {
  it('날짜만 있고 시간 입력칸이 없다', async () => {
    const user = userEvent.setup();

    renderScreen({ fetch: createStubFetch(baseRoutes()) });

    await user.click(await screen.findByRole('button', { name: t.actions.startStandalone }));

    expect(screen.getByLabelText(t.dialog.requestedShipDate)).toBeInTheDocument();
    expect(screen.queryByLabelText(/시간/)).not.toBeInTheDocument();
    expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument();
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

  it('US1-1·Q1 계정 범위의 사업부가 하나면 선택칸 없이 그 사업부 이름을 값으로 보인다(상세 개선안 A)', async () => {
    const user = userEvent.setup();

    renderScreen({ fetch: createStubFetch(baseRoutes()) });
    await openOrder(user);

    const headerPane = screen.getByRole('region', { name: t.panes.header });

    expect(await within(headerPane).findByText('합성 사업부 X')).toBeInTheDocument();
    expect(
      within(headerPane).queryByRole('combobox', { name: t.fields.businessUnit }),
    ).not.toBeInTheDocument();
    expect(within(headerPane).queryByText('출하 담당 공장')).not.toBeInTheDocument();
  });

  it('US1-2·Q2 범위에 사업부가 둘이면 빈 칸으로 열리고 창고 칸·[나누기]가 잠기며 「사업부를 고르세요」로 막힌다', async () => {
    const user = userEvent.setup();

    renderScreen({ fetch: createStubFetch(baseRoutes()) }, TWO_BU_SESSION);
    await openOrder(user);

    await waitFor(() => {
      expect(reasonText()).toBe(t.actionReasons.businessUnitMissing);
    });
    expect(screen.getByRole('button', { name: t.actions.submit })).toBeDisabled();
    expect(screen.getByRole('combobox', { name: t.lineTable.warehouseLabel(1) })).toHaveTextContent(
      t.lineTable.warehouseNeedsBusinessUnit,
    );
    expect(screen.getByRole('button', { name: t.actions.splitLineLabel(1) })).toBeDisabled();
  });

  it('US1-3·Q1 창고 선택지는 그 사업부의 활성 창고(「코드 · 이름」)뿐이고 불량창고·다른 사업부 창고는 없다', async () => {
    const user = userEvent.setup();

    renderScreen({ fetch: createStubFetch(baseRoutes()) });
    await openOrder(user);
    await screen.findByText('합성 사업부 X');

    await user.click(screen.getByRole('combobox', { name: t.lineTable.warehouseLabel(1) }));

    expect(
      await screen.findByRole('option', { name: 'SAMPLE-WH-9101 · 합성 창고 A' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('option', { name: 'SAMPLE-WH-9103 · 합성 창고 C' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('option', { name: 'SAMPLE-WH-9102 · 합성 창고 B' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /불량창고/u })).not.toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /창고 Y/u })).not.toBeInTheDocument();
  });

  it('FR-006 ERP 창고 코드와 같은 코드의 MES 창고가 없으면 창고 칸을 비워 둔다', async () => {
    const user = userEvent.setup();

    renderScreen({ fetch: createStubFetch(baseRoutes()) });
    await openOrder(user);
    await screen.findByText('합성 사업부 X');

    expect(
      screen.getByRole('combobox', { name: t.lineTable.warehouseLabel(1) }),
    ).not.toHaveTextContent(/합성 창고/u);
  });

  it('FR-006 ERP 창고 코드와 같은 코드의 MES 창고가 있으면 그 창고로 미리 채운다(상세 개선안 A)', async () => {
    const user = userEvent.setup();
    const routes = baseRoutes().map((route) =>
      route.match(new Request(`http://test.invalid${DETAIL_PATH}`))
        ? {
            ...route,
            respond: () =>
              jsonResponse({
                ...salesOrderDetailFixture,
                lines: salesOrderDetailFixture.lines!.map((line) => ({
                  ...line,
                  erpStorageLocationCode: 'SAMPLE-WH-9102',
                })),
              }),
          }
        : route,
    );

    renderScreen({ fetch: createStubFetch(routes) });
    await openOrder(user);

    await waitFor(() => {
      expect(
        screen.getByRole('combobox', { name: t.lineTable.warehouseLabel(1) }),
      ).toHaveTextContent('SAMPLE-WH-9102 · 합성 창고 B');
    });
  });

  it('ERP 에서 취소된 S/O 는 머리 표와 한 줄 안내만 보이고 편성 단추가 없다', async () => {
    const user = userEvent.setup();
    const routes = baseRoutes().map((route) =>
      route.match(new Request(`http://test.invalid${DETAIL_PATH}`))
        ? {
            ...route,
            respond: () =>
              jsonResponse({
                ...salesOrderDetailFixture,
                statusCode: 'CANCELLED',
                shipStatusCode: 'CANCELLED',
              }),
          }
        : route,
    );

    renderScreen({ fetch: createStubFetch(routes) });
    await user.click(
      await screen.findByRole('button', { name: t.table.selectRow('SAMPLE-SO-0001') }),
    );

    expect(await screen.findByText(t.blocked.cancelled)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.actions.submit })).not.toBeInTheDocument();
  });

  it('US1-6·Q5 창고를 고르지 않은 줄이 있으면 「출고 창고를 고르세요: 라인 1」로 막힌다', async () => {
    const user = userEvent.setup();

    renderScreen({ fetch: createStubFetch(baseRoutes()) });
    await openOrder(user);
    await screen.findByText('합성 사업부 X');

    await waitFor(() => {
      expect(reasonText()).toBe(t.actionReasons.warehouseMissing(1));
    });
  });

  it('US1-5·Q4 [나누기] 로 창고 A 40·B 40 이면 잔여 합 줄이 서고, 50·40 이면 붉게 막힌다', async () => {
    const user = userEvent.setup();

    renderScreen({ fetch: createStubFetch(baseRoutes()) });
    await openOrder(user);
    await screen.findByText('합성 사업부 X');
    await chooseWarehouse(user, 1, 'SAMPLE-WH-9101 · 합성 창고 A');

    await user.click(screen.getByRole('button', { name: t.actions.splitLineLabel(1) }));

    expect(screen.getByRole('combobox', { name: t.lineTable.warehouseLabel(2) })).toHaveTextContent(
      'SAMPLE-WH-9101 · 합성 창고 A',
    );
    await chooseWarehouse(user, 2, 'SAMPLE-WH-9102 · 합성 창고 B');

    const origin = screen.getByLabelText(t.lineTable.allocatedQtyLabel(1));
    const split = screen.getByLabelText(t.lineTable.allocatedQtyLabel(2));

    await user.clear(origin);
    await user.type(origin, '40');
    await user.clear(split);
    await user.type(split, '40');

    expect(
      screen.getByText(
        t.lineTable.splitTotal('SAMPLE-SO-0001 1행', 80, 80, '합성 창고 A 40, 합성 창고 B 40'),
      ),
    ).toBeInTheDocument();
    expect(reasonText()).toBe(t.actionReasons.requestedShipDateMissing);

    await user.clear(origin);
    await user.type(origin, '50');

    expect(
      screen.getByText(t.errors.splitOverRemaining(90, 80, '합성 창고 A 50, 합성 창고 B 40')),
    ).toBeInTheDocument();
    expect(reasonText()).toBe(t.actionReasons.splitOverRemaining('SAMPLE-SO-0001 1행'));
    expect(screen.getByRole('button', { name: t.actions.submit })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: t.actions.removeSplitLine(2) }));
    expect(screen.queryByLabelText(t.lineTable.allocatedQtyLabel(2))).not.toBeInTheDocument();
  });

  it('US1-4·Q3 첫 줄 창고를 고르면 새로 담은 줄이 그 창고로 시작하고 「첫 줄 창고로 채움」을 적는다', async () => {
    const user = userEvent.setup();

    renderScreen({ fetch: createStubFetch(baseRoutes()) });

    await user.click(await screen.findByRole('button', { name: t.actions.startStandalone }));
    expect(
      await screen.findByRole('combobox', { name: new RegExp(t.fields.businessUnit, 'u') }),
    ).toHaveTextContent('합성 사업부 X');
    await selectRowItem(user, 1, 'SAMPLE-ITEM-01');
    await chooseWarehouse(user, 1, 'SAMPLE-WH-9103 · 합성 창고 C');

    await user.click(screen.getByRole('button', { name: t.dialog.addLine }));

    expect(
      await screen.findByRole('combobox', { name: t.lineTable.warehouseLabel(2) }),
    ).toHaveTextContent('SAMPLE-WH-9103 · 합성 창고 C');
    expect(
      screen.getByRole('button', { name: `${t.notes.warehouseRule} ${t.notes.addLineWarehouse}` }),
    ).toBeInTheDocument();
    expect(screen.queryByText(t.notes.addLineWarehouse)).not.toBeInTheDocument();
  });

  it('US1-7·Q5 사업부를 바꾸면 다른 사업부 창고를 고른 줄을 비우고 띠로 다시 고르라 한다', async () => {
    const user = userEvent.setup();

    renderScreen({ fetch: createStubFetch(baseRoutes()) }, TWO_BU_SESSION);
    await openOrder(user);

    const businessUnit = await screen.findByRole('combobox', {
      name: new RegExp(t.fields.businessUnit, 'u'),
    });

    await user.click(businessUnit);
    await user.click(await screen.findByRole('option', { name: '합성 사업부 X' }));
    await chooseWarehouse(user, 1, 'SAMPLE-WH-9101 · 합성 창고 A');

    await user.click(businessUnit);
    await user.click(await screen.findByRole('option', { name: '합성 사업부 Y' }));

    expect(await screen.findByText(t.warehouseCleared.title(1))).toBeInTheDocument();
    expect(screen.getByText(t.warehouseCleared.description('합성 사업부 Y'))).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: t.lineTable.warehouseLabel(1) })).toHaveTextContent(
      t.lineTable.warehouseReselect,
    );

    await chooseWarehouse(user, 1, 'SAMPLE-WH-9105 · 합성 창고 Y');
    expect(screen.queryByText(t.warehouseCleared.title(1))).not.toBeInTheDocument();
  });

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

  it('[조회] 뒤 구분선 너머 단추가 팝업을 열고, 상세 자리에는 입력 상자가 서지 않는다', async () => {
    const user = userEvent.setup();

    renderScreen({ fetch: createStubFetch(baseRoutes()) });
    const dialog = await openStandalone(user);

    const divider = screen.getByRole('button', { name: t.filters.search }).nextElementSibling;

    expect(divider).toHaveClass('inspection-standard-filter-divider');
    expect(divider?.nextElementSibling).toBe(
      screen.getByRole('button', { name: t.actions.startStandalone }),
    );
    expect(dialog.getByRole('region', { name: t.panes.header })).toBeInTheDocument();
    expect(dialog.getByRole('region', { name: t.dialog.lines })).toBeInTheDocument();
    expect(screen.getAllByRole('region', { name: t.panes.header })).toHaveLength(1);
    expect(screen.getByText(t.empty.noTargetTitle)).toBeInTheDocument();
  });

  it('빈 필수 칸에 오류 글 · 자동 채움 안내 · 잠긴 사유를 적지 않고, 흐린 문구를 보인다 — 단추 잠금은 그대로', async () => {
    const user = userEvent.setup();

    renderScreen({ fetch: createStubFetch(baseRoutes()) });
    const dialog = await openStandalone(user);

    expect(
      await dialog.findByRole('combobox', { name: new RegExp(t.fields.businessUnit, 'u') }),
    ).toHaveTextContent('합성 사업부 X');
    expect(
      dialog.getByRole('combobox', { name: new RegExp(t.fields.customer, 'u') }),
    ).toHaveTextContent(t.fields.customerPlaceholder);
    expect(
      dialog.getByRole('combobox', { name: new RegExp(t.fields.shipToPartner, 'u') }),
    ).toHaveTextContent(t.fields.shipToPartnerPlaceholder);
    expect(dialog.getByRole('combobox', { name: t.lineTable.itemLabel(1) })).toHaveTextContent(
      t.lineTable.itemUnpicked,
    );

    expect(screen.queryByText(t.errors.customerRequired)).toBeNull();
    expect(screen.queryByText(t.errors.shipToPartnerRequired)).toBeNull();
    expect(screen.queryByText(t.errors.requestedShipDateRequired)).toBeNull();
    expect(screen.queryByText(t.actionReasons.noAllocatedLine)).toBeNull();
    expect(dialog.getByRole('button', { name: t.dialog.submit })).toBeDisabled();
  });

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
      screen.getByText(
        `${t.result.shipmentRequestNo('SAMPLE-SR-0001')} · ${t.result.lineCount(1)}`,
      ),
    ).toBeInTheDocument();
  });

  it('[취소] — 입력이 없으면 바로 닫고, 있으면 버릴지 묻는다', async () => {
    const user = userEvent.setup();

    renderScreen({ fetch: createStubFetch(baseRoutes()) });
    let dialog = await openStandalone(user);

    await dialog.findByRole('combobox', { name: new RegExp(t.fields.businessUnit, 'u') });
    await user.click(dialog.getByRole('button', { name: t.actions.cancel }));
    expect(screen.queryByRole('dialog', { name: t.dialog.standaloneTitle })).toBeNull();

    dialog = await openStandalone(user);
    await choose(
      user,
      dialog.getByRole('combobox', { name: new RegExp(t.fields.customer, 'u') }),
      'SAMPLE-CUST-01 · 합성 고객 가',
    );
    await user.click(dialog.getByRole('button', { name: t.actions.cancel }));

    const confirm = within(
      await screen.findByRole('dialog', { name: messages.common.unsavedLeave.title }),
    );

    await user.click(confirm.getByRole('button', { name: messages.common.unsavedLeave.keep }));
    expect(
      dialog.getByRole('combobox', { name: new RegExp(t.fields.customer, 'u') }),
    ).toHaveTextContent('합성 고객 가');

    await user.click(dialog.getByRole('button', { name: t.actions.cancel }));
    await user.click(
      within(
        await screen.findByRole('dialog', { name: messages.common.unsavedLeave.title }),
      ).getByRole('button', { name: messages.common.unsavedLeave.confirm }),
    );
    expect(screen.queryByRole('dialog', { name: t.dialog.standaloneTitle })).toBeNull();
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

  it('기준이 없으면 검사를 켠 줄에 「기준 없음」, 단추 줄에 「검사 생략 1줄」이 보이고, 검사를 끄면 사라진다', async () => {
    const user = userEvent.setup();

    renderScreen({ fetch: createStubFetch([readinessRoute('MISSING'), ...baseRoutes()]) });
    await fillOrder(user);

    expect(screen.queryByText(t.lineTable.inspectionPlanMissing)).toBeNull();

    await user.click(screen.getByRole('checkbox', { name: t.lineTable.inspectionLabel(1) }));

    expect(await screen.findByText(t.lineTable.inspectionPlanMissing)).toBeInTheDocument();
    expect(screen.getByText(t.actionBar.inspectionSkipped(1))).toBeInTheDocument();

    await user.click(screen.getByRole('checkbox', { name: t.lineTable.inspectionLabel(1) }));

    expect(screen.queryByText(t.lineTable.inspectionPlanMissing)).toBeNull();
    expect(screen.queryByText(t.actionBar.inspectionSkipped(1))).toBeNull();
  });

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

  it('머리 줄 「검사」 전체를 끌 때도 기준이 있는 줄이 있으면 확인한다(#496)', async () => {
    const user = userEvent.setup();

    renderScreen({ fetch: createStubFetch([readinessRoute('READY'), ...baseRoutes()]) });
    await fillOrder(user);
    const all = screen.getByRole('checkbox', { name: t.lineTable.inspectionAll });
    await waitFor(() => {
      expect(all).toHaveProperty('checked', true);
    });

    await user.click(all);
    const confirm = within(await screen.findByRole('dialog', { name: t.inspectionOff.title }));
    await user.click(confirm.getByRole('button', { name: t.inspectionOff.confirm }));

    expect(screen.getByRole('checkbox', { name: t.lineTable.inspectionLabel(1) })).toHaveProperty(
      'checked',
      false,
    );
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
