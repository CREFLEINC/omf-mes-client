import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation, useNavigate, useRoutes } from 'react-router';
import { describe, expect, it } from 'vitest';

import { AppLayout } from '../app/layout';
import { NAV_ENTRIES } from '../app/nav-tree';
import {
  DISPOSITION_SCREEN_PATH,
  dispositionEntryPath,
} from '../screens/disposition-decision/filters';
import { WORK_ORDER_PROGRESS_PATH } from '../screens/work-order-progress/filters';
import { SessionProvider } from '../patterns/session';
import { expandAllNavGroups } from '../test/nav-groups';
import {
  SYNTHETIC_SESSION,
  signedInRoute,
  signedOutRoute,
  withSessionStub,
} from '../test/session-harness';
import {
  groupsResponse as equipmentGroupsResponse,
  plantsResponse as equipmentPlantsResponse,
  processesResponse as equipmentProcessesResponse,
} from '../screens/equipment-master/fixtures';
import {
  gaugesResponse,
  plantsResponse as gaugePlantsResponse,
} from '../screens/gauge-master/fixtures';
import {
  plantsResponse as toolPlantsResponse,
  toolsResponse,
} from '../screens/tool-master/fixtures';
import {
  applicationsResponse,
  calendarsResponse,
  plantsResponse as calendarPlantsResponse,
} from '../screens/work-calendar/fixtures';
import { queueResponse as iqcQueueResponse } from '../screens/iqc-inspection/fixtures';
import { sessionBody } from '../screens/login/fixtures';
import {
  notificationEventListBody,
  notificationFixtures,
  notificationListBody,
} from '../screens/notification-center/fixtures';
import { countDetailBody } from '../screens/stocktaking/fixtures';
import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../test/api-harness';
import { appRouter } from './index';

const routedPaths = (): string[] =>
  (appRouter.routes[0]?.children ?? [])
    .map((route) => route.path)
    .filter((path): path is string => path !== undefined)
    .map((path) => `/${path}`);

const topLevelPaths = (): string[] =>
  appRouter.routes.map((route) => route.path).filter((path): path is string => path !== undefined);

const sidebarHrefs = (): string[] => {
  renderWithProviders(
    <SessionProvider>
      <AppLayout>본문</AppLayout>
    </SessionProvider>,
    { session: SYNTHETIC_SESSION },
  );

  expandAllNavGroups();

  return within(screen.getByRole('navigation', { name: '주 메뉴' }))
    .getAllByRole('link')
    .map((link) => link.getAttribute('href') ?? '');
};

const hubTabLinks = async (hubLabel: string): Promise<{ name: string; href: string | null }[]> => {
  const user = userEvent.setup();

  renderWithProviders(
    <SessionProvider>
      <AppLayout>본문</AppLayout>
    </SessionProvider>,
    { session: SYNTHETIC_SESSION },
  );

  expandAllNavGroups();

  await user.click(
    within(screen.getByRole('navigation', { name: '주 메뉴' })).getByRole('link', {
      name: hubLabel,
    }),
  );

  return within(screen.getByRole('navigation', { name: hubLabel }))
    .getAllByRole('link')
    .map((link) => ({ name: link.textContent ?? '', href: link.getAttribute('href') }));
};

const hubTab = (hubLabel: string, tabLabel: string): HTMLElement =>
  within(screen.getByRole('navigation', { name: hubLabel })).getByRole('link', {
    name: tabLabel,
  });

const findCurrentHubTab = async (hubLabel: string, tabLabel: string): Promise<HTMLElement> => {
  const nav = await screen.findByRole('navigation', { name: hubLabel });
  const tab = within(nav).getByRole('link', { name: tabLabel });
  expect(tab).toHaveAttribute('aria-current', 'page');
  return tab;
};

const AppRoutes = () => useRoutes(appRouter.routes);

const RoutedApp = () => (
  <SessionProvider>
    <AppRoutes />
  </SessionProvider>
);

const LocationProbe = () => {
  const location = useLocation();

  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>;
};

const currentLocation = (): string => screen.getByTestId('location').textContent ?? '';

const BackProbe = () => {
  const navigate = useNavigate();

  return (
    <button
      type="button"
      onClick={() => {
        void navigate(-1);
      }}
    >
      뒤로
    </button>
  );
};

const renderRoutedApp = (
  route: string,
  routes: StubRoute[],
  { dataRouter = false }: { dataRouter?: boolean } = {},
): void => {
  renderWithProviders(
    <>
      <RoutedApp />
      <LocationProbe />
      <BackProbe />
    </>,
    { fetch: createStubFetch(routes), route, session: SYNTHETIC_SESSION, dataRouter },
  );

  expandAllNavGroups();
};

const isGet = (request: Request, pathname: string): boolean =>
  request.method === 'GET' && new URL(request.url).pathname === pathname;

const listBody = (items: unknown[]) => ({
  items,
  page: { page: 1, size: 50, total: items.length },
});

const lookupRoute = (pathname: string, items: unknown[]): StubRoute => ({
  match: (request) => isGet(request, pathname),
  respond: () => jsonResponse(listBody(items)),
});

const productionOrderRoutes = (): StubRoute[] => [
  lookupRoute('/planning/production-orders', []),
  lookupRoute('/production/work-orders', []),
  lookupRoute('/mdm/code-values', []),
  lookupRoute('/mdm/uoms', []),
];

const warehouseLocationRoutes = (): StubRoute[] => [
  lookupRoute('/mdm/warehouses', []),
  lookupRoute('/mdm/locations', []),
  lookupRoute('/mdm/items', []),
  lookupRoute('/mdm/uoms', []),
];

const notificationCenterRoutes = (): StubRoute[] => [
  {
    match: (request) => isGet(request, '/app/notifications'),
    respond: () => jsonResponse(notificationListBody(notificationFixtures)),
  },
  {
    match: (request) => isGet(request, '/app/notification-events'),
    respond: () => jsonResponse(notificationEventListBody()),
  },
  {
    match: (request) => isGet(request, '/app/notifications/unread-count'),
    respond: () => jsonResponse({ unreadCount: 2 }),
  },
];

const alarmRecipientRoutes = (): StubRoute[] => [
  {
    match: (request) => isGet(request, '/app/notification-events'),
    respond: () =>
      jsonResponse({ items: [{ eventCode: 'WORK_SESSION_STARTED', eventName: '생산 실행' }] }),
  },
  lookupRoute('/mdm/departments', []),
];

const iqcInspectionRoutes = (): StubRoute[] => [
  signedInRoute(SYNTHETIC_SESSION),
  lookupRoute('/mdm/code-values', [{ code: 'OA-SYN', codeName: '합성 OA 공장' }]),
  lookupRoute('/mdm/plants', [
    { plantId: 8401, businessUnitId: 8301, plantCode: 'OA-SYN', plantName: '합성 OA 공장' },
  ]),
  {
    match: (request) => isGet(request, '/quality/inspection-requests'),
    respond: () => jsonResponse(iqcQueueResponse()),
  },
];

const equipmentMasterRoutes = (): StubRoute[] => [
  {
    match: (request) => isGet(request, '/mdm/equipment-groups'),
    respond: () => jsonResponse(equipmentGroupsResponse()),
  },
  {
    match: (request) => isGet(request, '/mdm/plants'),
    respond: () => jsonResponse(equipmentPlantsResponse()),
  },
  {
    match: (request) => isGet(request, '/mdm/processes'),
    respond: () => jsonResponse(equipmentProcessesResponse()),
  },
];

const gaugeMasterRoutes = (): StubRoute[] => [
  {
    match: (request) => isGet(request, '/mdm/equipments'),
    respond: () => jsonResponse(gaugesResponse()),
  },
  {
    match: (request) => isGet(request, '/mdm/plants'),
    respond: () => jsonResponse(gaugePlantsResponse()),
  },
  lookupRoute('/mdm/uoms', []),
  lookupRoute('/mdm/code-values', []),
];

const toolMasterRoutes = (): StubRoute[] => [
  {
    match: (request) => isGet(request, '/mdm/molds'),
    respond: () => jsonResponse(toolsResponse()),
  },
  {
    match: (request) => isGet(request, '/mdm/plants'),
    respond: () => jsonResponse(toolPlantsResponse()),
  },
  lookupRoute('/mdm/code-values', []),
];

const workCalendarRoutes = (): StubRoute[] => [
  {
    match: (request) => isGet(request, '/mdm/work-calendars'),
    respond: () => jsonResponse(calendarsResponse()),
  },
  {
    match: (request) => isGet(request, '/mdm/work-calendar-applications'),
    respond: () => jsonResponse(applicationsResponse()),
  },
  {
    match: (request) => isGet(request, '/mdm/plants'),
    respond: () => jsonResponse(calendarPlantsResponse()),
  },
];

const collectionChannelRoutes = (): StubRoute[] => [
  {
    match: (request) => isGet(request, '/mdm/equipments'),
    respond: () =>
      jsonResponse({
        items: [
          {
            equipmentId: 3001,
            plantId: 11,
            equipmentCode: 'EQ-101',
            equipmentName: '가상 성형기 1호',
            equipmentTypeCode: 'PRESS',
            statusCode: 'IN_SERVICE',
            calibrationRequired: false,
            isActive: true,
          },
        ],
        page: { page: 1, size: 100, total: 1 },
      }),
  },
  {
    match: (request) => isGet(request, '/mdm/plants'),
    respond: () => jsonResponse(calendarPlantsResponse()),
  },
  {
    match: (request) => isGet(request, '/maintenance/collection-channels'),
    respond: () => jsonResponse({ items: [] }),
  },
  {
    match: (request) => isGet(request, '/maintenance/collection-channels/observations'),
    respond: () => jsonResponse({ items: [] }),
  },
  lookupRoute('/mdm/uoms', []),
];

const shotConversionRoutes = (): StubRoute[] => [
  {
    match: (request) => isGet(request, '/app/operation-policies'),
    respond: (request) =>
      jsonResponse(
        new URL(request.url).searchParams.get('policyCode') === 'SHOT_CONVERSION_RATIO'
          ? {
              items: [
                {
                  operationPolicyId: 9001,
                  policyCode: 'SHOT_CONVERSION_RATIO',
                  valueNumeric: 0.25,
                  itemId: 21,
                  effectiveFrom: '2026-01-01',
                },
              ],
              page: { page: 1, size: 200, total: 1 },
            }
          : { items: [], page: { page: 1, size: 200, total: 0 } },
      ),
  },
  {
    match: (request) => isGet(request, '/app/operation-policies/effective'),
    respond: () => jsonResponse({ policyCode: 'SHOT_CONVERSION_RATIO', resolved: false }),
  },
  lookupRoute('/mdm/items', [
    { itemId: 21, itemCode: 'ITM-201', itemName: '가상 하우징', isActive: true },
  ]),
  lookupRoute('/mdm/processes', []),
  lookupRoute('/mdm/plants', []),
  lookupRoute('/mdm/business-units', []),
  lookupRoute('/mdm/molds', []),
];

const lotStatusRoutes = (): StubRoute[] => [
  lookupRoute('/mdm/code-values', []),
  lookupRoute('/mdm/warehouses', []),
  lookupRoute('/mdm/items', []),
];

const suspiciousMaterialHoldRoutes = (): StubRoute[] => [
  lookupRoute('/quality/lot-statuses', []),
  lookupRoute('/mdm/items', []),
  lookupRoute('/mdm/warehouses', []),
  lookupRoute('/mdm/uoms', []),
  lookupRoute('/mdm/code-values', []),
];

const inspectionResultRoutes = (): StubRoute[] => [
  lookupRoute('/mdm/code-values', []),
  lookupRoute('/mdm/items', []),
  lookupRoute('/mdm/processes', []),
];

const dispositionRoutes = (): StubRoute[] => [
  lookupRoute('/quality/nonconformances', []),
  lookupRoute('/mdm/items', []),
  lookupRoute('/mdm/uoms', []),
];

const workOrderCloseRoutes = (): StubRoute[] => [
  {
    match: (request) => isGet(request, '/mdm/code-values'),
    respond: (request) => {
      const isStatus =
        new URL(request.url).searchParams.get('codeGroupCode') === 'WORK_ORDER_STATUS';
      const items = isStatus
        ? [{ code: 'IN_PROGRESS', codeName: '진행', displayOrder: 1, isActive: true }]
        : [];
      return jsonResponse({ items, page: { page: 1, size: 200, total: items.length } });
    },
  },
  lookupRoute('/planning/production-orders', []),
  {
    match: (request) => isGet(request, '/production/work-orders'),
    respond: () =>
      jsonResponse({
        items: [
          {
            workOrderId: 9701,
            workOrderNo: 'SYN-WO-9701',
            productionPlanId: 9501,
            routingOperationId: 9601,
            itemId: 9801,
            orderQty: 12,
            uomId: 9901,
            workOrderTypeCode: 'NORMAL',
            priorityNo: 1,
            statusCode: 'IN_PROGRESS',
          },
        ],
        page: { page: 1, size: 20, total: 1 },
      }),
  },
  {
    match: (request) => isGet(request, '/mdm/items/9801'),
    respond: () =>
      jsonResponse({
        item: {
          itemId: 9801,
          itemCode: 'SYN-ITEM-9801',
          itemName: '합성 마감 품목',
          itemTypeCode: 'MATERIAL',
          baseUomId: 9901,
          lotControlled: false,
          serialControlTypeCode: 'NONE',
          inspectionRequired: false,
          fifoPolicyCode: 'FIFO',
          negativeStockAllowed: false,
          isActive: true,
        },
        editability: { codeEditable: false, reason: 'RECEIVED_FROM_ERP', referenceCount: null },
      }),
  },
  lookupRoute('/mdm/uoms', [
    { uomId: 9901, uomCode: 'SYN-EA', uomName: '합성 개', decimalScale: 0, isActive: true },
  ]),
  {
    match: (request) => isGet(request, '/integration/outbound-item-settings'),
    respond: () => jsonResponse({ items: [] }),
  },
];

describe('appRouter', () => {
  it('사이드바가 가리키는 주소가 전부 라우트 표에 있다', () => {
    const routes = routedPaths();

    for (const href of sidebarHrefs()) {
      expect(routes).toContain(href);
    }
  });

  it('탭 막대가 가리키는 주소도 전부 라우트 표에 있다', () => {
    const routes = routedPaths();
    const missing = NAV_ENTRIES.map((entry) => entry.to).filter((to) => !routes.includes(to));

    expect(missing).toEqual([]);
  });

  it('입하 예정 조회가 자재창고 앞머리로 등록돼 있다', () => {
    expect(routedPaths()).toContain('/logistics/inbound-schedule');
  });

  it('재고 현황·상태 조회도 같은 자재창고 앞머리를 쓴다', () => {
    expect(routedPaths()).toContain('/logistics/stock-status');
    expect(routedPaths()).not.toContain('/inventory/stock-status');
  });

  it('옛 초과 입하 분리 주소가 자재창고 앞머리로 남아 있다', () => {
    expect(routedPaths()).toContain('/logistics/over-receipt-split');
  });

  it('옛 자재 입고 처리 주소가 자재창고 앞머리로 남아 있다', () => {
    expect(routedPaths()).toContain('/logistics/goods-receipt');
  });

  it('옛 자재 입고 처리 주소로 들어오면 질의가 붙어도 입고 관리에 조건 없이 착지한다', async () => {
    const oldRoute = (appRouter.routes[0]?.children ?? []).find(
      (route) => route.path === 'logistics/goods-receipt',
    );
    const OldAddress = () =>
      useRoutes([
        { path: '/logistics/goods-receipt', element: oldRoute?.element },
        { path: '/logistics/inbound-schedule', element: <LocationProbe /> },
      ]);

    renderWithProviders(<OldAddress />, {
      fetch: createStubFetch([]),
      route: '/logistics/goods-receipt?ir=7501&status=RECEIVED',
      session: SYNTHETIC_SESSION,
    });

    await waitFor(() => {
      expect(currentLocation()).toBe('/logistics/inbound-schedule');
    });
  });

  it('옛 재고실사 주소가 자재창고 앞머리로 남아 있다', () => {
    expect(routedPaths()).toContain('/logistics/stocktaking');
    expect(routedPaths()).toContain('/shipment/product-stocktaking');
    expect(routedPaths()).not.toContain('/inventory/stocktaking');
  });

  const renderOldStocktaking = (path: string, route: string, stubs: StubRoute[] = []): void => {
    const oldRoute = (appRouter.routes[0]?.children ?? []).find(
      (entry) => entry.path === path.slice(1),
    );
    const OldAddress = () =>
      useRoutes([
        { path, element: oldRoute?.element },
        { path: '/logistics/stock-status', element: <LocationProbe /> },
        { path: '/shipment/product-stock-status', element: <LocationProbe /> },
      ]);

    renderWithProviders(<OldAddress />, {
      fetch: createStubFetch(stubs),
      route,
      session: SYNTHETIC_SESSION,
    });
  };

  it('옛 재고실사 주소로 들어오면 현황 관리의 위치별로 옮긴다', async () => {
    renderOldStocktaking('/logistics/stocktaking', '/logistics/stocktaking?wh=12&prog=1');

    await waitFor(() => {
      expect(currentLocation()).toBe('/logistics/stock-status?wh=12&view=location');
    });
  });

  it('옛 주소에 실사 번호가 있으면 그 실사의 창고를 조회 조건에 건 채 옮긴다', async () => {
    renderOldStocktaking('/shipment/product-stocktaking', '/shipment/product-stocktaking?ct=7', [
      {
        match: (request) => new URL(request.url).pathname.endsWith('/inventory/counts/7'),
        respond: () => jsonResponse(countDetailBody({ inventoryCountId: 7, warehouseId: 10 })),
      },
    ]);

    await waitFor(() => {
      expect(currentLocation()).toBe('/shipment/product-stock-status?wh=10&view=location');
    });
  });

  it('공급사 반품 처리가 자재창고 앞머리로 등록돼 있다', () => {
    expect(routedPaths()).toContain('/logistics/supplier-return');
    expect(routedPaths()).not.toContain('/logistics/goods-issues');
  });

  it('폐기 품의·기타출고가 자재창고 앞머리로 등록돼 있다', () => {
    expect(routedPaths()).toContain('/logistics/disposal-issue');
    expect(routedPaths()).not.toContain('/logistics/goods-issues');
    expect(routedPaths()).not.toContain('/approval/disposal-issue');
  });

  it('결재선 정의가 시스템 관리 앞머리로 등록돼 있다', () => {
    expect(routedPaths()).toContain('/system/approval-route');
    expect(routedPaths()).not.toContain('/master-data/approval-route');
  });

  it('비밀번호 변경이 시스템 관리 앞머리로 등록돼 있다', () => {
    expect(routedPaths()).toContain('/system/password-change');
  });

  it('W-CO-06 단말기-공정 매핑을 시스템 관리 아래에 둔다', () => {
    expect(routedPaths()).toContain('/system/terminal-process-map');
    expect(routedPaths()).not.toContain('/account/password');
    expect(routedPaths()).not.toContain('/app/users/me:change-password');
  });

  it('결재함이 승인 앞머리로 등록돼 있다', () => {
    expect(routedPaths()).toContain('/approval/inbox');
    expect(routedPaths()).not.toContain('/system/approval-inbox');
    expect(routedPaths()).not.toContain('/app/approval-requests');
  });

  it('긴급 IQC 생략 한도승인 주소가 없다', () => {
    expect(routedPaths()).not.toContain('/logistics/iqc-skip-approval');
  });

  it('재고조정이 자재창고 앞머리로 등록돼 있다', () => {
    expect(routedPaths()).toContain('/logistics/stock-adjust');
    expect(routedPaths()).not.toContain('/inventory/adjustments');
    expect(routedPaths()).not.toContain('/logistics/stock-status/adjust');
  });

  it('알림센터가 알림 앞머리로 등록돼 있다', () => {
    expect(routedPaths()).toContain('/notification/center');
  });

  it('W-CO-04 공지·전달을 알림 아래에 둔다', () => {
    expect(routedPaths()).toContain('/notification/notices');
    expect(routedPaths()).not.toContain('/app/notifications');
    expect(routedPaths()).not.toContain('/system/notification-center');
  });

  it('W-CO-08 창고 배치도를 기준정보 아래에 둔다', () => {
    expect(routedPaths()).toContain('/master-data/warehouse-layout');
  });

  it('물류 전표 조회·취소가 자재창고 앞머리로 등록돼 있다', () => {
    expect(routedPaths()).toContain('/logistics/document-progress');
    expect(routedPaths()).not.toContain('/approval/document-progress');
    expect(routedPaths()).not.toContain('/logistics/goods-receipts');
    expect(routedPaths()).not.toContain('/logistics/document-progresses');
  });
});

describe('appRouter — 옛 적치 규칙 주소', () => {
  it('사이드바의 창고·위치 묶음에 적치 규칙 탭이 없다', async () => {
    const links = await hubTabLinks('창고·위치');

    expect(links).toContainEqual({
      name: '창고·Location',
      href: '/master-data/warehouse-location',
    });
    expect(links.map((link) => link.href)).not.toContain('/master-data/putaway-rule');
  });

  it('옛 주소로 들어가면 창고·Location 화면으로 넘어간다', async () => {
    renderRoutedApp('/master-data/putaway-rule?wh=9201', warehouseLocationRoutes());

    await waitFor(() => {
      expect(currentLocation()).toBe('/master-data/warehouse-location');
    });
  });
});

describe('appRouter — 없앤 재고조정 탭', () => {
  it('메뉴에 재고조정 탭이 없다', () => {
    renderWithProviders(
      <SessionProvider>
        <AppLayout>본문</AppLayout>
      </SessionProvider>,
      { session: SYNTHETIC_SESSION },
    );

    expandAllNavGroups();
    const menu = screen.getByRole('navigation', { name: '주 메뉴' });

    expect(within(menu).getByRole('link', { name: '자재 재고 관리' })).toHaveAttribute(
      'href',
      '/logistics/stock-status',
    );
    expect(
      within(menu)
        .getAllByRole('link')
        .map((link) => link.getAttribute('href')),
    ).not.toContain('/logistics/stock-adjust');
  });

  it('옛 주소로 들어가면 자재 현황 관리로 넘어간다', async () => {
    renderRoutedApp('/logistics/stock-adjust', warehouseLocationRoutes());

    await waitFor(() => {
      expect(currentLocation()).toBe('/logistics/stock-status');
    });
  });

  it('옛 제품 주소는 제품 현황 관리로 넘어간다', async () => {
    renderRoutedApp('/shipment/product-stock-adjust', warehouseLocationRoutes());

    await waitFor(() => {
      expect(currentLocation()).toBe('/shipment/product-stock-status');
    });
  });

  it('실사 번호를 단 옛 조정 링크는 그 실사를 고른 재고실사로 넘어간다', async () => {
    renderRoutedApp('/logistics/stock-adjust?count=9101', warehouseLocationRoutes());

    await waitFor(() => {
      expect(currentLocation()).toBe('/logistics/stocktaking?ct=9101');
    });
  });
});

const PROTECTED_ENTRY = '/master-data/warehouse-location';

describe('appRouter — 계정 로그인의 자리', () => {
  it('최상위 라우트에 있고 셸 자식 목록에는 없다', () => {
    expect(topLevelPaths()).toContain('/login');
    expect(routedPaths()).not.toContain('/login');
  });

  it('앞머리 없는 주소를 쓴다', () => {
    expect(topLevelPaths()).not.toContain('/system/login');
    expect(topLevelPaths()).not.toContain('/app/sessions');
  });

  it('사이드바에 로그인 항목이 없다', () => {
    const hrefs = sidebarHrefs();

    expect(hrefs).toContain('/master-data/warehouse-location');
    expect(hrefs).not.toContain('/login');

    const nav = screen.getByRole('navigation', { name: '주 메뉴' });

    expect(within(nav).queryByText('로그인')).not.toBeInTheDocument();
  });

  it('그 주소로 들어가면 사이드바 없이 로그인 화면이 선다', () => {
    renderWithProviders(<RoutedApp />, { route: '/login', session: null });

    expect(screen.getByRole('heading', { level: 1, name: messages.login.title })).toBeVisible();
    expect(screen.getByLabelText(messages.login.fields.loginId)).toBeInTheDocument();

    expect(screen.queryByRole('navigation')).toBeNull();
    expect(screen.queryByRole('banner')).toBeNull();
  });

  it('로그인에 성공하면 셸 안으로 들어가고 상단 바에 이름이 선다', async () => {
    const user = userEvent.setup();
    const session = sessionBody();

    renderWithProviders(<RoutedApp />, {
      session: null,
      route: '/login',
      fetch: (request) =>
        Promise.resolve(
          request.method === 'POST' && new URL(request.url).pathname === '/app/sessions'
            ? jsonResponse(session)
            : jsonResponse(listBody([])),
        ),
    });

    await user.type(screen.getByLabelText(messages.login.fields.loginId), 'SYN-LOGIN-01');
    await user.type(screen.getByLabelText(messages.login.fields.password), 'SYN-PW-VALUE-01');
    await user.click(screen.getByRole('button', { name: messages.login.actions.submit }));

    const nav = await screen.findByRole('navigation', { name: '주 메뉴' });

    expect(nav).toBeInTheDocument();

    const shellTopbar = screen
      .getAllByRole('banner')
      .find((element) => within(element).queryByText('SAMJINLND VINA MES 관리웹') !== null);

    if (shellTopbar === undefined) {
      throw new Error('셸 상단 바를 찾지 못했습니다');
    }

    expect(within(shellTopbar).getByText(session.userName)).toBeInTheDocument();

    expect(screen.queryByLabelText(messages.login.fields.password)).toBeNull();
  });

  it('로그인하지 않고 업무 주소로 들어가면 로그인 화면이 선다', async () => {
    renderWithProviders(
      <>
        <RoutedApp />
        <LocationProbe />
      </>,
      { session: null, route: PROTECTED_ENTRY },
    );

    expect(
      await screen.findByRole('heading', { level: 1, name: messages.login.title }),
    ).toBeVisible();
    expect(currentLocation()).toBe('/login');

    expect(screen.queryByRole('navigation', { name: '주 메뉴' })).toBeNull();
  });

  it('막혀서 로그인한 사람은 원래 가려던 주소로 돌아간다', async () => {
    const user = userEvent.setup();
    const session = sessionBody();

    renderWithProviders(
      <>
        <RoutedApp />
        <LocationProbe />
      </>,
      {
        session: null,
        route: PROTECTED_ENTRY,
        fetch: (request) =>
          Promise.resolve(
            request.method === 'POST' && new URL(request.url).pathname === '/app/sessions'
              ? jsonResponse(session)
              : jsonResponse(listBody([])),
          ),
      },
    );

    await screen.findByRole('heading', { level: 1, name: messages.login.title });

    await user.type(screen.getByLabelText(messages.login.fields.loginId), 'SYN-LOGIN-01');
    await user.type(screen.getByLabelText(messages.login.fields.password), 'SYN-PW-VALUE-01');
    await user.click(screen.getByRole('button', { name: messages.login.actions.submit }));

    await waitFor(() => {
      expect(currentLocation()).toBe(PROTECTED_ENTRY);
    });
  });
});

describe('appRouter — IQC 수입검사·판정의 진입 경로', () => {
  it('사이드바에 이 화면 항목이 있다', () => {
    expect(sidebarHrefs()).toContain('/logistics/iqc-inspection');

    const nav = screen.getByRole('navigation', { name: '주 메뉴' });

    expect(within(nav).getByRole('link', { name: '검사 조회·판정' })).toHaveAttribute(
      'href',
      '/logistics/iqc-inspection',
    );
  });

  it('품질 관리 섹션의 첫 항목으로 구매 / 자재 관리 바로 뒤에 선다', () => {
    const hrefs = sidebarHrefs();

    expect(hrefs.indexOf('/logistics/iqc-inspection')).toBe(
      hrefs.indexOf('/logistics/document-progress') + 1,
    );
    expect(hrefs.indexOf('/master-data/inspection-standard')).toBe(
      hrefs.indexOf('/logistics/iqc-inspection') + 1,
    );
  });

  it('그 주소로 들어가면 화면이 첫 상태로 선다', async () => {
    renderRoutedApp('/logistics/iqc-inspection', iqcInspectionRoutes(), { dataRouter: true });

    expect(
      await screen.findByRole('region', { name: messages.iqcInspection.queue.heading }),
    ).toBeInTheDocument();
  });

  it('첫 진입에 검사 대기 큐가 실제로 그려진다', async () => {
    renderRoutedApp('/logistics/iqc-inspection', iqcInspectionRoutes(), { dataRouter: true });

    expect(await screen.findByRole('button', { name: /IR-2026-0001/ })).toBeInTheDocument();
  });
});

describe('appRouter — Lot Status 현황·변경이력 조회의 진입 경로', () => {
  it('품질 관리의 LOT 상태 묶음 줄이 화면 주소를 가리킨다', () => {
    expect(sidebarHrefs()).toContain('/quality/lot-status');

    const nav = screen.getByRole('navigation', { name: '주 메뉴' });
    expect(within(nav).getByRole('link', { name: 'LOT 상태' })).toHaveAttribute(
      'href',
      '/quality/lot-status',
    );
  });

  it('LOT 상태 묶음의 첫 탭이 LOT 상태 조회다', async () => {
    expect((await hubTabLinks('LOT 상태'))[0]).toEqual({
      name: 'LOT 현황',
      href: '/quality/lot-status',
    });
  });

  it('그 주소로 들어가면 LOT 조회의 첫 상태가 선다', async () => {
    renderRoutedApp('/quality/lot-status', lotStatusRoutes());

    expect(await screen.findByRole('region', { name: 'LOT 조회 조건' })).toBeVisible();
    expect(hubTab('LOT 상태', 'LOT 현황')).toHaveAttribute('aria-current', 'page');
    const hubActions = document.getElementById('hub-actions');
    const layoutGroup = await screen.findByRole('group', {
      name: messages.common.inspectionHub.layoutLabel,
    });
    expect(screen.queryByRole('group', { name: '현재 상태' })).toBeNull();
    expect(hubActions).not.toContainElement(layoutGroup);
    expect(layoutGroup.closest('.filter-view-tools')).not.toBeNull();
    expect(screen.queryAllByRole('heading', { level: 1 })).toHaveLength(0);
    expect(screen.queryByRole('navigation', { name: '탐색 경로' })).toBeNull();
  });
});

describe('appRouter — LOT 현황에 합친 옛 LOT 상태 탭 주소', () => {
  it.each(['/quality/lot-status-history', '/quality/lot-status-transition'])(
    '%s 는 LOT 현황으로 넘긴다',
    async (path) => {
      renderRoutedApp(path, lotStatusRoutes());

      await waitFor(() => expect(currentLocation()).toBe('/quality/lot-status'));
      expect(hubTab('LOT 상태', 'LOT 현황')).toHaveAttribute('aria-current', 'page');
      expect(await screen.findByRole('region', { name: 'LOT 조회 조건' })).toBeVisible();
    },
  );

  it('탭 막대에 「LOT 상태 이력」 · 「LOT 상태 변경」 탭이 없다', () => {
    renderRoutedApp('/quality/lot-status', lotStatusRoutes());

    const tabs = screen.getByRole('navigation', { name: 'LOT 상태' });
    expect(within(tabs).queryByRole('link', { name: 'LOT 상태 이력' })).toBeNull();
    expect(within(tabs).queryByRole('link', { name: 'LOT 상태 변경' })).toBeNull();
  });

  it('옛 주소는 라우트 표에 남아 있다 — API 리소스 주소는 아니다', () => {
    expect(routedPaths()).toContain('/quality/lot-status-transition');
    expect(routedPaths()).toContain('/quality/lot-status-history');
    expect(routedPaths()).not.toContain('/quality/lot-status-transitions');
  });
});

describe('appRouter — 의심자재 등록의 진입 경로', () => {
  it('LOT 상태 묶음의 의심자재 등록 탭을 키보드로 열면 탭이 켜지고 첫 상태가 선다', async () => {
    const user = userEvent.setup();
    renderRoutedApp('/quality/lot-status', [
      ...lotStatusRoutes(),
      ...suspiciousMaterialHoldRoutes(),
    ]);

    const link = hubTab('LOT 상태', messages.suspiciousMaterialHold.title);
    link.focus();
    await user.keyboard('{Enter}');

    await waitFor(() => expect(currentLocation()).toBe('/quality/suspicious-material-hold'));
    expect(hubTab('LOT 상태', messages.suspiciousMaterialHold.title)).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(await screen.findByText('조건에 맞는 LOT이 없습니다.')).toBeVisible();
    expect(screen.queryAllByRole('heading', { level: 1 })).toHaveLength(0);
    expect(screen.queryByRole('navigation', { name: '탐색 경로' })).toBeNull();
  });

  it('화면 주소는 보류 API 컬렉션이 아니라 exact 공개 route다', () => {
    expect(routedPaths()).toContain('/quality/suspicious-material-hold');
    expect(routedPaths()).not.toContain('/quality/lot-holds');
    expect(routedPaths()).not.toContain('/quality/suspicious-material-holds');
  });
});

describe('appRouter — 검사실적·검사결과 조회의 진입 경로', () => {
  it('품질관리 메뉴의 검사 실적·결과 줄을 키보드로 열면 첫 탭(검사실적)이 선다', async () => {
    const user = userEvent.setup();
    renderRoutedApp('/quality/suspicious-material-hold', [
      ...suspiciousMaterialHoldRoutes(),
      ...inspectionResultRoutes(),
    ]);

    const link = screen.getByRole('link', { name: '검사 실적·결과' });
    link.focus();
    await user.keyboard('{Enter}');

    await waitFor(() => expect(currentLocation()).toMatch(/^\/quality\/inspection-results(\?|$)/));
    const tabs = screen.getByRole('navigation', { name: '검사 실적·결과' });
    expect(within(tabs).getByRole('link', { name: '검사 결과' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(tabs).getByRole('link', { name: '불량 분석' })).toHaveAttribute(
      'href',
      '/quality/defect-analysis',
    );
    expect(
      screen.queryByRole('heading', { level: 1, name: '검사실적·검사결과 조회' }),
    ).not.toBeInTheDocument();
  });

  it('목록은 공개 route 에 서고, 측정치 전체 보기 쪽은 없다(상세 안의 표 · omf-all-around#217)', () => {
    expect(routedPaths()).toContain('/quality/inspection-results');
    expect(routedPaths()).not.toContain(
      '/quality/inspection-results/:inspectionResultId/measurements',
    );
  });
});

describe('appRouter — 품질 승인 처리 삭제(omf-all-around#352)', () => {
  it('품질 승인 처리 주소와 메뉴는 없다', () => {
    expect(routedPaths()).not.toContain('/quality/approvals');
    renderRoutedApp('/quality/lot-status', lotStatusRoutes());
    expect(screen.queryByRole('link', { name: '품질 승인 처리' })).toBeNull();
  });
});

describe('appRouter — 부적합 처분 관리의 진입 경로', () => {
  it('메뉴에 「부적합 처분 관리」가 없고, 옛 주소는 IQC 탭으로 넘긴다', async () => {
    renderRoutedApp('/quality/dispositions', [...lotStatusRoutes(), ...dispositionRoutes()]);

    await waitFor(() => expect(currentLocation()).toBe('/logistics/iqc-inspection'));
    expect(screen.queryByRole('link', { name: '부적합 처분 관리' })).toBeNull();
  });

  it('⭐ 다른 화면이 부르는 진입 주소와 등록된 라우트가 «같다»', () => {
    expect(routedPaths()).toContain(DISPOSITION_SCREEN_PATH);
    expect(dispositionEntryPath(1001).startsWith(DISPOSITION_SCREEN_PATH)).toBe(true);
  });

  it('⭐ W/O 진행현황이 아는 자기 주소와 등록된 라우트가 «같다»', () => {
    expect(routedPaths()).toContain(WORK_ORDER_PROGRESS_PATH);
  });

  it('화면 주소는 exact 정식 route이고 테스트용 단수 주소는 없다', () => {
    expect(routedPaths()).not.toContain('/quality/disposition');
    expect(routedPaths()).not.toContain('/disposition-decision');
    expect(routedPaths()).not.toContain('/quality/disposition-decisions');
  });
});

describe('appRouter — 재고 재등록의 진입 경로', () => {
  it('옛 재등록 주소가 남아 제품 현황 관리로 넘긴다', () => {
    expect(routedPaths()).toContain('/shipment/stock-reinstatements');
    expect(routedPaths()).toContain('/shipment/product-stock-status');
  });
});

describe('appRouter — W/O 마감의 진입 경로', () => {
  it('생산 메뉴를 키보드로 열면 실제 마감 화면의 첫 상태가 선다', async () => {
    const user = userEvent.setup();
    renderRoutedApp('/quality/lot-status', [...workOrderCloseRoutes(), ...lotStatusRoutes()]);

    const link = screen.getByRole('link', { name: messages.workOrderClose.title });
    link.focus();
    await user.keyboard('{Enter}');

    await waitFor(() => expect(currentLocation()).toBe('/production/work-order-close'));
    expect(
      screen.queryByRole('heading', { level: 1, name: messages.workOrderClose.title }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: '탐색 경로' })).toHaveTextContent(
      messages.workOrderClose.title,
    );
    const pane = screen.getByRole('region', { name: messages.workOrderClose.candidateList.pane });
    expect(await within(pane).findByRole('button', { name: 'SYN-WO-9701 선택' })).toBeVisible();
    expect(await within(pane).findByText(/합성 마감 품목/)).toBeVisible();
  });

  it('화면 주소는 API close 리소스가 아니라 정확한 공개 route다', () => {
    expect(routedPaths()).toContain('/production/work-order-close');
    expect(routedPaths()).not.toContain('/production/work-orders/:workOrderId:close');
  });
});

describe('appRouter — 작업지시 목록 작업함의 진입 경로', () => {
  it('생산 관리 메뉴(작업지시 목록)를 키보드로 열면 작업함이 「전체」 조건으로 선다', async () => {
    const user = userEvent.setup();
    renderRoutedApp('/quality/lot-status', [...productionOrderRoutes(), ...lotStatusRoutes()]);

    const link = within(screen.getByRole('navigation', { name: '주 메뉴' })).getByRole('link', {
      name: '작업계획',
    });
    link.focus();
    await user.keyboard('{Enter}');

    await waitFor(() => expect(currentLocation()).toBe('/production/production-orders'));
    const breadcrumb = await screen.findByRole('navigation', { name: '탐색 경로' });
    expect(within(breadcrumb).getByText(messages.erpWorkOrderFlow.breadcrumbRoot)).toBeVisible();
    expect(within(breadcrumb).getByText(messages.erpWorkOrderFlow.title)).toBeVisible();
    expect(screen.queryByRole('navigation', { name: '작업계획' })).toBeNull();
    expect(screen.queryAllByRole('heading', { level: 1 })).toHaveLength(0);
    expect(await screen.findByText(messages.erpWorkOrderFlow.list.emptyTitle)).toBeVisible();
  });

  it('작업함과 처리 화면 주소는 API 리소스가 아니라 화면 route다', () => {
    expect(routedPaths()).toContain('/production/production-orders');
    expect(routedPaths()).toContain('/production/production-orders/:productionOrderNo');
    expect(routedPaths()).not.toContain('/planning/production-orders');
  });
});

describe('appRouter — 합친 옛 주소', () => {
  it('대상 없는 전개, 편성 주소는 작업함으로 넘어간다', async () => {
    renderRoutedApp('/production/production-plans', productionOrderRoutes());
    await waitFor(() => expect(currentLocation()).toBe('/production/production-orders'));
    expect(screen.queryByRole('link', { name: 'W/O 전개·편성' })).toBeNull();
  });

  it('대상 없는 4M 배정 주소는 작업함으로 넘어간다', async () => {
    renderRoutedApp('/production/work-order-assignments', productionOrderRoutes());
    await waitFor(() => expect(currentLocation()).toBe('/production/production-orders'));
  });

  it('확정, 배포 주소는 작업함의 「배포 대기」 조건으로 넘어간다', async () => {
    renderRoutedApp('/production/work-order-release', productionOrderRoutes());
    await waitFor(() =>
      expect(currentLocation()).toBe('/production/production-orders?state=RELEASE_PENDING'),
    );
    expect(screen.queryByRole('link', { name: 'W/O 확정·배포·생산LOT 선발행' })).toBeNull();
  });

  it('옛 주소는 그대로 route에 남는다', () => {
    expect(routedPaths()).toContain('/production/production-plans');
    expect(routedPaths()).toContain('/production/work-order-assignments');
    expect(routedPaths()).toContain('/production/work-order-release');
  });
});

describe('appRouter — 알림센터의 진입 경로', () => {
  it('사이드바에 이 화면 항목이 있다', () => {
    expect(sidebarHrefs()).toContain('/notification/center');

    const nav = screen.getByRole('navigation', { name: '주 메뉴' });

    expect(within(nav).getByText('알림센터')).toBeInTheDocument();
  });

  it('그 주소로 들어가면 알림센터 화면이 첫 상태로 선다', async () => {
    renderRoutedApp('/notification/center', notificationCenterRoutes());

    expect(
      await screen.findByRole('heading', {
        level: 2,
        name: messages.notificationCenter.panes.list,
      }),
    ).toBeInTheDocument();
    expect(screen.queryAllByRole('heading', { level: 1 })).toHaveLength(0);
  });

  it('첫 진입에 기간을 주소에 심지 않는다', async () => {
    renderRoutedApp('/notification/center', notificationCenterRoutes());

    await screen.findByRole('heading', { level: 2, name: messages.notificationCenter.panes.list });

    expect(screen.getByTestId('location').textContent).not.toContain('from=');
  });
});

describe('appRouter — 알람 수신자 설정의 진입 경로', () => {
  it('시스템 관리의 결재선 정의 바로 뒤에 사이드바 항목이 있다', () => {
    const hrefs = sidebarHrefs();

    expect(hrefs).toContain('/notification/recipient-settings');
    expect(hrefs.indexOf('/notification/recipient-settings')).toBe(
      hrefs.indexOf('/system/approval-route') + 1,
    );
    expect(hrefs.indexOf('/notification/notices')).toBe(hrefs.indexOf('/notification/center') + 1);
  });

  it('그 주소로 들어가면 알람 수신자 설정 화면이 선다', async () => {
    renderRoutedApp('/notification/recipient-settings', alarmRecipientRoutes(), {
      dataRouter: true,
    });

    expect(
      await screen.findByText(messages.alarmRecipientSettings.state.selectDepartment),
    ).toBeInTheDocument();
    expect(currentLocation()).toBe('/notification/recipient-settings');
  });
});

describe('appRouter — 물류 전표 조회·취소의 진입 경로', () => {
  const docProgress = messages.documentProgress;

  const SYNTHETIC_DOCUMENT_NO = 'SYN-GR-2026-0001';

  it('사이드바에 이 화면 항목이 있다', () => {
    expect(sidebarHrefs()).toContain('/logistics/document-progress');

    const nav = screen.getByRole('navigation', { name: '주 메뉴' });

    expect(within(nav).getByText('물류 전표 조회·취소')).toBeInTheDocument();
  });

  it('그 주소로 들어가면 물류 전표 조회·취소 화면이 첫 상태로 선다', async () => {
    renderRoutedApp('/logistics/document-progress', []);

    expect(await screen.findByText(docProgress.empty.noDocumentTypeTitle)).toBeInTheDocument();
  });

  it('그 주소로 들어가도 요청이 하나도 나가지 않는다', async () => {
    const requests: Request[] = [];

    renderWithProviders(<RoutedApp />, {
      session: SYNTHETIC_SESSION,
      route: '/logistics/document-progress',
      fetch: (request) => {
        requests.push(request);

        return Promise.resolve(jsonResponse(listBody([])));
      },
    });

    expect(await screen.findByText(docProgress.empty.noDocumentTypeTitle)).toBeInTheDocument();

    const isOaLookup = (request: Request) => {
      const url = new URL(request.url);
      return (
        url.pathname.endsWith('/mdm/plants') ||
        (url.pathname.endsWith('/mdm/code-values') &&
          url.searchParams.get('codeGroupCode') === 'INSPECTION_SHEET_PLANT')
      );
    };
    const isIqcBadge = (request: Request) => {
      const url = new URL(request.url);
      return (
        url.pathname.endsWith('/quality/inspection-requests') &&
        ['IQC', 'PQC', 'OQC'].includes(url.searchParams.get('inspectionTypeCode') ?? '') &&
        url.searchParams.get('size') === '1'
      );
    };
    const isStatusOptions = (request: Request) => {
      const url = new URL(request.url);
      return (
        url.pathname.endsWith('/mdm/code-values') &&
        url.searchParams.get('codeGroupCode') === 'LOGISTICS_DOCUMENT_STATUS'
      );
    };
    const isInboxBadge = (request: Request) => {
      const url = new URL(request.url);
      return (
        (url.pathname.endsWith('/app/approval-requests') &&
          (url.searchParams.get('myTurnOnly') === 'true' ||
            url.searchParams.get('requestedByMe') === 'true') &&
          url.searchParams.get('size') === '1') ||
        url.pathname.endsWith('/app/notifications/unread-count')
      );
    };
    expect(
      requests.filter(
        (request) =>
          !isOaLookup(request) &&
          !isIqcBadge(request) &&
          !isStatusOptions(request) &&
          !isInboxBadge(request),
      ),
    ).toHaveLength(0);
  });

  it('사이드바 항목을 누르면 그 주소로 가고 조건 줄이 첫 상태로 돌아온다', async () => {
    const user = userEvent.setup();

    renderRoutedApp(`/logistics/document-progress?q=${SYNTHETIC_DOCUMENT_NO}&conly=1`, []);

    expect(await screen.findByLabelText(docProgress.fields.q)).toHaveValue(SYNTHETIC_DOCUMENT_NO);

    const nav = screen.getByRole('navigation', { name: '주 메뉴' });

    await user.click(within(nav).getByRole('link', { name: '물류 전표 조회·취소' }));

    await waitFor(() => {
      expect(currentLocation()).toBe('/logistics/document-progress');
    });
    expect(screen.getByLabelText(docProgress.fields.q)).toHaveValue('');
    expect(
      screen.queryByRole('button', { name: docProgress.filters.chipRemoveCancellableOnly }),
    ).toBeNull();
  });

  it('메뉴로 들어간 뒤 뒤로가기 한 번이면 앞 자리로 돌아온다', async () => {
    const user = userEvent.setup();

    renderRoutedApp(`/logistics/document-progress?q=${SYNTHETIC_DOCUMENT_NO}&conly=1`, []);

    await screen.findByText(docProgress.empty.noDocumentTypeTitle);

    const before = currentLocation();
    const nav = screen.getByRole('navigation', { name: '주 메뉴' });

    await user.click(within(nav).getByRole('link', { name: '물류 전표 조회·취소' }));
    await waitFor(() => {
      expect(currentLocation()).toBe('/logistics/document-progress');
    });

    await user.click(screen.getByRole('button', { name: '뒤로' }));

    await waitFor(() => {
      expect(currentLocation()).toBe(before);
    });
    expect(screen.getByLabelText(docProgress.fields.q)).toHaveValue(SYNTHETIC_DOCUMENT_NO);
  });

  it('메뉴와 화면 어디에도 내부 번호가 글자로 나오지 않는다', async () => {
    renderRoutedApp('/logistics/document-progress?sel=9101', []);

    await screen.findByText(docProgress.empty.noDocumentTypeTitle);

    expect(currentLocation()).toContain('sel=9101');

    const nav = screen.getByRole('navigation', { name: '주 메뉴' });
    const main = screen.getByRole('main');

    for (const internalId of ['9101']) {
      expect(nav.textContent).not.toContain(internalId);
      expect(main.textContent).not.toContain(internalId);
    }
  });
});

describe('appRouter — 생산라인 관리의 진입 경로', () => {
  it('사이드바의 생산라인 관리 줄이 이 화면을 가리킨다', () => {
    sidebarHrefs();

    expect(
      within(screen.getByRole('navigation', { name: '주 메뉴' })).getByRole('link', {
        name: messages.equipmentMaster.title,
      }),
    ).toHaveAttribute('href', '/equipment/master');
  });

  it('기준정보 관리에서 공정(Routing) 바로 뒤에 선다', () => {
    const hrefs = sidebarHrefs();

    expect(hrefs.indexOf('/equipment/master')).toBe(hrefs.indexOf('/master-data/routing') + 1);
    expect(hrefs.indexOf('/equipment/master')).toBeLessThan(
      hrefs.indexOf('/master-data/warehouse-location'),
    );
  });

  it('그 주소로 들어가면 화면이 첫 상태로 선다', async () => {
    renderRoutedApp('/equipment/master', equipmentMasterRoutes());

    expect(
      await screen.findByRole('tab', { name: messages.equipmentMaster.views.assets }),
    ).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByRole('navigation', { name: '설비' })).toBeNull();
    expect(screen.queryAllByRole('heading', { level: 1 })).toHaveLength(0);
  });

  it('첫 진입에 설비 그룹 목록이 실제로 그려진다', async () => {
    renderRoutedApp('/equipment/master', equipmentMasterRoutes());

    expect(await screen.findByRole('button', { name: 'GRP-A' })).toBeInTheDocument();
  });

  it('주소 앞머리가 설비 영역을 따른다', () => {
    expect(
      NAV_ENTRIES.map((entry) => entry.to).filter((href) => href.startsWith('/equipment/')),
    ).toEqual([
      '/equipment/master',
      '/equipment/tool-master',
      '/equipment/shot-conversion',
      '/equipment/gauge-master',
      '/equipment/work-calendar',
    ]);
  });
});

describe('appRouter — 작업 캘린더 설정의 진입 경로', () => {
  it('사이드바의 작업 캘린더 설정 줄이 이 화면을 가리킨다', () => {
    sidebarHrefs();

    expect(
      within(screen.getByRole('navigation', { name: '주 메뉴' })).getByRole('link', {
        name: '작업 캘린더 설정',
      }),
    ).toHaveAttribute('href', '/equipment/work-calendar');
  });

  it('기준정보 관리에서 교대 관리 바로 앞에 선다', () => {
    const hrefs = sidebarHrefs();

    expect(hrefs.indexOf('/master-data/shifts')).toBe(
      hrefs.indexOf('/equipment/work-calendar') + 1,
    );
  });

  it('라우트 표에 주소가 있다', () => {
    expect(routedPaths()).toContain('/equipment/work-calendar');
  });

  it('그 주소로 들어가면 화면이 첫 상태로 선다', async () => {
    renderRoutedApp('/equipment/work-calendar', workCalendarRoutes());

    const crumb = await screen.findByRole('navigation', {
      name: messages.common.shell.breadcrumb,
    });
    expect(crumb).toHaveTextContent('기준정보 관리');
    expect(crumb).toHaveTextContent('작업 캘린더 설정');
    expect(screen.queryAllByRole('heading', { level: 1 })).toHaveLength(0);
  });

  it('첫 진입에 캘린더 목록이 실제로 그려진다', async () => {
    renderRoutedApp('/equipment/work-calendar', workCalendarRoutes());

    expect(await screen.findByRole('button', { name: 'CAL-A' })).toBeInTheDocument();
  });

  it('첫 진입에 캘린더를 골라 일자를 고치러 갈 수 있다', async () => {
    renderRoutedApp('/equipment/work-calendar', workCalendarRoutes());

    await screen.findByRole('button', { name: 'CAL-A' });

    expect(
      screen.getByRole('button', { name: messages.workCalendar.actions.addCalendarTarget }),
    ).toBeEnabled();
    expect(
      screen.getByRole('region', { name: messages.workCalendar.grid.title }),
    ).toBeInTheDocument();
  });
});

describe('appRouter — 타발수 환산 파라미터 설정의 진입 경로', () => {
  it('사이드바의 툴·금형 묶음에서 이 화면 탭으로 닿는다', async () => {
    await hubTabLinks('툴·금형');

    expect(hubTab('툴·금형', '타발수 환산 파라미터 설정')).toHaveAttribute(
      'href',
      '/equipment/shot-conversion',
    );
  });

  it('툴·금형 묶음에서 툴 마스터 바로 뒤 탭이다', async () => {
    expect((await hubTabLinks('툴·금형')).map((tab) => tab.href)).toEqual([
      '/equipment/tool-master',
      '/equipment/shot-conversion',
    ]);
  });

  it('라우트 표에 주소가 있다', () => {
    expect(routedPaths()).toContain('/equipment/shot-conversion');
  });

  it('그 주소로 들어가면 화면이 첫 상태로 선다', async () => {
    renderRoutedApp('/equipment/shot-conversion', shotConversionRoutes());

    expect(await findCurrentHubTab('툴·금형', '타발수 환산 파라미터 설정')).toBeInTheDocument();
    expect(screen.queryAllByRole('heading', { level: 1 })).toHaveLength(0);
  });

  it('첫 진입에 비율 정책이 실제로 그려진다', async () => {
    renderRoutedApp('/equipment/shot-conversion', shotConversionRoutes());

    const list = await screen.findByRole('table', {
      name: messages.shotConversion.board.listLabel,
    });
    expect(await within(list).findByText('ITM-201 · 가상 하우징')).toBeInTheDocument();
  });

  it('첫 진입에 정책을 더하러 갈 수 있다', async () => {
    renderRoutedApp('/equipment/shot-conversion', shotConversionRoutes());

    expect(
      await screen.findByRole('button', { name: messages.shotConversion.actions.addTarget }),
    ).toBeEnabled();
  });
});

describe('appRouter — 수집 채널 매핑 관리의 진입 경로', () => {
  it('사이드바에 없다', () => {
    expect(sidebarHrefs()).not.toContain('/equipment/collection-channels');
  });

  it('라우트 표에 주소가 있다', () => {
    expect(routedPaths()).toContain('/equipment/collection-channels');
  });

  it('그 주소로 들어가면 화면이 첫 상태로 선다', async () => {
    renderRoutedApp('/equipment/collection-channels', collectionChannelRoutes());

    expect(await screen.findByText('EQ-101')).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: '설비' })).toBeNull();
  });

  it('첫 진입에 설비 목록이 실제로 그려진다', async () => {
    renderRoutedApp('/equipment/collection-channels', collectionChannelRoutes());

    expect(await screen.findByText('EQ-101')).toBeInTheDocument();
  });

  it('첫 진입에 설비를 골라 채널을 더하러 갈 수 있다', async () => {
    const user = userEvent.setup();

    renderRoutedApp('/equipment/collection-channels', collectionChannelRoutes());

    await user.click(
      await screen.findByRole('button', {
        name: messages.collectionChannel.equipment.selectLabel('EQ-101', '가상 성형기 1호'),
      }),
    );

    expect(
      await screen.findByRole('button', {
        name: messages.collectionChannel.actions.addChannel,
      }),
    ).toBeEnabled();
  });
});

describe('appRouter — 툴/금형/지그 마스터의 진입 경로', () => {
  it('사이드바의 툴·금형 묶음 줄이 이 화면을 가리키고 첫 탭이 이 화면이다', async () => {
    const tabs = await hubTabLinks('툴·금형');

    expect(tabs[0]).toEqual({ name: '툴/금형/지그 마스터', href: '/equipment/tool-master' });
    expect(
      within(screen.getByRole('navigation', { name: '주 메뉴' })).getByRole('link', {
        name: '툴·금형',
      }),
    ).toHaveAttribute('href', '/equipment/tool-master');
  });

  it('같은 섹션의 설비 묶음 바로 뒤에 선다', () => {
    const hrefs = sidebarHrefs();

    expect(hrefs.indexOf('/equipment/tool-master')).toBe(hrefs.indexOf('/equipment/master') + 1);
  });

  it('라우트 표에 주소가 있다', () => {
    expect(routedPaths()).toContain('/equipment/tool-master');
  });

  it('그 주소로 들어가면 화면이 첫 상태로 선다', async () => {
    renderRoutedApp('/equipment/tool-master', toolMasterRoutes());

    expect(await findCurrentHubTab('툴·금형', '툴/금형/지그 마스터')).toBeInTheDocument();
    expect(screen.queryAllByRole('heading', { level: 1 })).toHaveLength(0);
  });

  it('첫 진입에 툴 목록이 실제로 그려진다', async () => {
    renderRoutedApp('/equipment/tool-master', toolMasterRoutes());

    expect(await screen.findByRole('button', { name: 'TL-01' })).toBeInTheDocument();
  });

  it('무엇이 보이는지 변명하는 배너가 없다', async () => {
    renderRoutedApp('/equipment/tool-master', toolMasterRoutes());

    await screen.findByRole('button', { name: 'TL-01' });

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('첫 진입에 등록과 엑셀 올리기를 곧바로 시작할 수 있다', async () => {
    renderRoutedApp('/equipment/tool-master', toolMasterRoutes());

    await screen.findByRole('button', { name: 'TL-01' });

    expect(
      screen.getByRole('button', { name: messages.toolMaster.actions.addToolTarget }),
    ).toBeEnabled();
    expect(
      screen.getByRole('button', { name: messages.toolMaster.actions.importTools }),
    ).toBeEnabled();
  });
});

describe('appRouter — 계측기 마스터의 진입 경로', () => {
  it('사이드바에서 툴·금형 바로 뒤에 계측기 마스터가 서고 검교정 이력은 없다', () => {
    const hrefs = sidebarHrefs();

    expect(hrefs.indexOf('/equipment/gauge-master')).toBe(
      hrefs.indexOf('/equipment/tool-master') + 1,
    );
    expect(hrefs).not.toContain('/equipment/gauge-calibration');
    expect(hrefs.indexOf('/master-data/warehouse-location')).toBe(
      hrefs.indexOf('/equipment/gauge-master') + 1,
    );
  });

  it('라우트 표에는 주소가 있다', () => {
    expect(routedPaths()).toContain('/equipment/gauge-master');
  });

  it('그 주소로 들어가면 화면이 첫 상태로 선다', async () => {
    renderRoutedApp('/equipment/gauge-master', gaugeMasterRoutes());

    expect(
      await screen.findByRole('region', { name: messages.gaugeMaster.paneTitle }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('region', { name: messages.gaugeMaster.detail.title }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: '계측기' })).toBeNull();
    expect(screen.queryAllByRole('heading', { level: 1 })).toHaveLength(0);
  });

  it('첫 진입에 계측기 목록이 실제로 그려진다', async () => {
    renderRoutedApp('/equipment/gauge-master', gaugeMasterRoutes());

    expect(await screen.findByRole('cell', { name: 'GA-01' })).toBeInTheDocument();
  });

  it('설비 섹션 앞머리를 쓴다', () => {
    expect(routedPaths().filter((path) => path.startsWith('/equipment/'))).toEqual(
      expect.arrayContaining(['/equipment/master', '/equipment/gauge-master']),
    );
  });
});
