import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation, useNavigate, type NavigateFunction } from 'react-router';
import { describe, expect, it } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubFetch,
  type StubRoute,
} from '../../test/api-harness';
import { SessionProvider } from '../../patterns/session';
import { pickDate } from '../../test/date-picker';
import {
  bomComponentFixtures,
  bomFixtures,
  itemFixtures,
  itemResourceMapFixtures,
  processFixtures,
  routingFixtures,
  routingOperationFixtures,
  uomConversionFixtures,
  uomFixtures,
} from './fixtures';
import { ItemExtendedAttrsScreen } from './screen';
import type { Item } from './types';

type ItemResourceMapRow = (typeof itemResourceMapFixtures)[number];

const ROUTE = '/master-data/item-extended-attrs';

const ITEMS_PATH = '/mdm/items';
const UOMS_PATH = '/mdm/uoms';
const uomConversionsPath = (itemId = 1001): string =>
  `${ITEMS_PATH}/${String(itemId)}/uom-conversions`;

interface RecordedRequest {
  method: string;
  url: URL;
  headers: Headers;
  body: string;
}

const createRecordingFetch = (
  routes: StubRoute[],
): { fetch: StubFetch; requests: RecordedRequest[] } => {
  const requests: RecordedRequest[] = [];
  const stub = createStubFetch(routes);

  const fetch: StubFetch = async (request) => {
    requests.push({
      method: request.method,
      url: new URL(request.url),
      headers: new Headers(request.headers),
      body: request.method === 'GET' ? '' : await request.clone().text(),
    });

    return stub(request);
  };

  return { fetch, requests };
};

const isGet = (request: Request, pathname: string): boolean =>
  request.method === 'GET' && new URL(request.url).pathname === pathname;

interface PageStub {
  page: number;
  size: number;
  total: number;
}

const DEFAULT_PAGE: PageStub = { page: 1, size: 50, total: itemFixtures.length };

const itemListRoute = (items = itemFixtures, pageMeta: PageStub = DEFAULT_PAGE): StubRoute => ({
  match: (request) => isGet(request, ITEMS_PATH),
  respond: () => jsonResponse({ items, page: pageMeta }),
});

const itemDetailRoute = (itemId = 1001): StubRoute => ({
  match: (request) => isGet(request, `${ITEMS_PATH}/${String(itemId)}`),
  respond: () =>
    jsonResponse(
      {
        item: itemFixtures.find((row) => row.itemId === itemId),
        editability: { codeEditable: false, reason: 'EDITABLE', referenceCount: 3 },
      },
      { headers: { ETag: 'W/"7"' } },
    ),
});

const uomsRoute = (items = uomFixtures): StubRoute => ({
  match: (request) => isGet(request, UOMS_PATH),
  respond: () => jsonResponse({ items, page: { page: 1, size: 50, total: items.length } }),
});

const errorRoute = (pathname: string, status = 500): StubRoute => ({
  match: (request) => new URL(request.url).pathname === pathname,
  respond: () => jsonResponse({ message: '조회에 실패했습니다' }, { status }),
});

const isPut = (request: Request, pathname: string): boolean =>
  request.method === 'PUT' && new URL(request.url).pathname === pathname;

const itemSaveRoute = (itemId = 1001): StubRoute => ({
  match: (request) => isPut(request, `${ITEMS_PATH}/${String(itemId)}`),
  respond: () =>
    jsonResponse(
      itemFixtures.find((row) => row.itemId === itemId),
      {
        headers: { ETag: 'W/"8"' },
      },
    ),
});

const itemSaveFailureRoute = (status: number, body: unknown, itemId = 1001): StubRoute => ({
  match: (request) => isPut(request, `${ITEMS_PATH}/${String(itemId)}`),
  respond: () => jsonResponse(body, { status }),
});

const itemDetailByIdRoute = ({ withEtag = true } = {}): StubRoute => ({
  match: (request) =>
    request.method === 'GET' && /^\/mdm\/items\/\d+$/.test(new URL(request.url).pathname),
  respond: (request) => {
    const itemId = Number(new URL(request.url).pathname.split('/').pop());
    const item = itemFixtures.find((row) => row.itemId === itemId);

    if (item === undefined) return jsonResponse({ message: '없는 품목입니다' }, { status: 404 });

    return jsonResponse(
      { item, editability: { codeEditable: false, reason: 'EDITABLE', referenceCount: 3 } },
      withEtag ? { headers: { ETag: 'W/"7"' } } : {},
    );
  },
});

const uomConversionsRoute = (
  items = uomConversionFixtures,
  itemId = 1001,
  { withEtag = true } = {},
): StubRoute => ({
  match: (request) => isGet(request, uomConversionsPath(itemId)),
  respond: () => jsonResponse({ items }, withEtag ? { headers: { ETag: 'W/"2"' } } : {}),
});

const uomConversionSaveRoute = (items = uomConversionFixtures, itemId = 1001): StubRoute => ({
  match: (request) => isPut(request, uomConversionsPath(itemId)),
  respond: () => jsonResponse({ items }),
});

const BOMS_PATH = '/planning/boms';
const setDefaultPath = (bomId: number): string => `${BOMS_PATH}/${String(bomId)}:set-default`;

const bomListRoute = (items = bomFixtures): StubRoute => ({
  match: (request) => isGet(request, BOMS_PATH),
  respond: () => jsonResponse({ items }),
});

const setDefaultFailureRoute = (status: number, body: unknown, bomId = 2001): StubRoute => ({
  match: (request) =>
    request.method === 'POST' && new URL(request.url).pathname === setDefaultPath(bomId),
  respond: () => jsonResponse(body, { status }),
});

const componentsPath = (bomId: number): string => `${BOMS_PATH}/${String(bomId)}/components`;

const bomComponentsRoute = (items = bomComponentFixtures, bomId = 2001): StubRoute => ({
  match: (request) => isGet(request, componentsPath(bomId)),
  respond: () => jsonResponse({ items }),
});

const ROUTINGS_PATH = '/planning/routings';

const routingsRoute = (items = routingFixtures): StubRoute => ({
  match: (request) => isGet(request, ROUTINGS_PATH),
  respond: () => jsonResponse({ items }),
});

const routingOperationsRoute = (byRoutingId = routingOperationFixtures): StubRoute => ({
  match: (request) =>
    request.method === 'GET' &&
    /^\/planning\/routings\/\d+\/operations$/.test(new URL(request.url).pathname),
  respond: (request) => {
    const routingId = Number(new URL(request.url).pathname.split('/')[3]);

    return jsonResponse({ items: byRoutingId[routingId] ?? [] });
  },
});

const PROCESSES_PATH = '/mdm/processes';

const processesRoute = (items = processFixtures): StubRoute => ({
  match: (request) => isGet(request, PROCESSES_PATH),
  respond: () => jsonResponse({ items, page: { page: 1, size: 50, total: items.length } }),
});

interface SubsidiaryRouteOverrides {
  itemDetail?: StubRoute;
  uomConversions?: StubRoute;
}

const subsidiaryRoutes = (overrides: SubsidiaryRouteOverrides = {}): StubRoute[] => [
  itemListRoute(),
  overrides.itemDetail ?? itemDetailByIdRoute(),
  uomsRoute(),
  overrides.uomConversions ?? uomConversionsRoute(),
];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface HistoryProbe {
  search: () => string;
  back: () => void;
  go: (search: string) => void;
}

let probeNavigate: NavigateFunction | null = null;
let probeSearch = '';

const RouterProbe = () => {
  const location = useLocation();

  probeNavigate = useNavigate();
  probeSearch = location.search;

  return null;
};

const CODE_VALUES_PATH = '/mdm/code-values';

const CODE_VALUES: Record<string, { code: string; codeName: string }[]> = {
  ITEM_TYPE: [
    { code: 'RAW_MATERIAL', codeName: '원자재' },
    { code: 'FINISHED', codeName: '완제품' },
    { code: 'SYN-TYPE-A', codeName: '합성 유형 A' },
  ],
  MASTER_VERSION_STATUS: [{ code: 'SYN-BOM-STATUS-A', codeName: '합성 상태 A' }],
  MES_CATEGORY: [{ code: 'SYN-MES-CAT-A', codeName: '합성 구분 A' }],
};

const codeValuesRoute = (): StubRoute => ({
  match: (request) => isGet(request, CODE_VALUES_PATH),
  respond: (request) => {
    const items = CODE_VALUES[new URL(request.url).searchParams.get('codeGroupCode') ?? ''] ?? [];

    return jsonResponse({ items, page: { page: 1, size: 100, total: items.length } });
  },
});

const codeValueGets = (requests: RecordedRequest[], codeGroupCode: string): RecordedRequest[] =>
  requests.filter(
    (request) =>
      request.url.pathname === CODE_VALUES_PATH &&
      request.url.searchParams.get('codeGroupCode') === codeGroupCode,
  );

const renderScreen = (routes: StubRoute[], search = '') => {
  const { fetch, requests } = createRecordingFetch([...routes, codeValuesRoute()]);

  probeNavigate = null;
  probeSearch = '';

  const { queryClient } = renderWithProviders(
    <SessionProvider>
      <ItemExtendedAttrsScreen />
      <RouterProbe />
    </SessionProvider>,
    { session: null, fetch, route: `${ROUTE}${search}` },
  );

  const history: HistoryProbe = {
    search: () => probeSearch,
    back: () => {
      act(() => {
        probeNavigate?.(-1);
      });
    },
    go: (next: string) => {
      act(() => {
        probeNavigate?.(`${ROUTE}${next}`);
      });
    },
  };

  return { requests, queryClient, history, user: userEvent.setup() };
};

const requestsTo = (requests: RecordedRequest[], pathname: string): RecordedRequest[] =>
  requests.filter((request) => request.url.pathname === pathname);

const itemListPane = (): HTMLElement => screen.getByRole('region', { name: '품목 목록' });
const typeSelect = (): HTMLElement => screen.getByRole('combobox', { name: '품목유형' });

const itemOriginPane = (): HTMLElement => screen.getByLabelText('품목 원본 정보');

const selectFirstItem = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole('button', { name: 'SYN-ITEM-01 선택' }));
};

const findOriginContent = (): Promise<HTMLElement> => screen.findByLabelText('품목코드');

describe('ItemExtendedAttrsScreen — 좌 목록', () => {
  it('화면에 들어오는 즉시 품목을 조회한다 — 계약에 필수 쿼리가 없다', async () => {
    const { requests } = renderScreen([itemListRoute()]);

    expect(await screen.findByRole('button', { name: 'SYN-ITEM-01 선택' })).toBeInTheDocument();
    expect(requestsTo(requests, ITEMS_PATH)).toHaveLength(1);
  });

  it('주소의 조건을 그대로 서버에 싣는다 — 새로고침에 살아남는다', async () => {
    const { requests } = renderScreen([itemListRoute()], '?q=SYN&inactive=1&page=2');

    await waitFor(() => {
      expect(requestsTo(requests, ITEMS_PATH)).toHaveLength(1);
    });

    const query = requestsTo(requests, ITEMS_PATH)[0]!.url.searchParams;
    expect(query.get('q')).toBe('SYN');
    expect(query.get('includeInactive')).toBe('true');
    expect(query.get('page')).toBe('2');
  });

  it('조회 실패에 배너와 다시 시도가 난다', async () => {
    const { requests, user } = renderScreen([errorRoute(ITEMS_PATH)]);

    expect(await screen.findByText('목록을 불러오지 못했습니다')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '다시 시도' }));

    await waitFor(() => {
      expect(requestsTo(requests, ITEMS_PATH).length).toBeGreaterThan(1);
    });
  });
});

describe('ItemExtendedAttrsScreen — 품목 미선택 (M11)', () => {
  it('우 칸 조회 요청이 0회다', async () => {
    const { requests } = renderScreen([itemListRoute()]);

    await screen.findByRole('button', { name: 'SYN-ITEM-01 선택' });

    expect(requestsTo(requests, `${ITEMS_PATH}/1001`)).toHaveLength(0);
    expect(requestsTo(requests, `${ITEMS_PATH}/0`)).toHaveLength(0);
    expect(requestsTo(requests, UOMS_PATH)).toHaveLength(0);
  });

  it('우 칸이 「먼저 고르세요」를 낸다', async () => {
    renderScreen([itemListRoute()]);

    expect(await screen.findByText('품목을 선택해 주세요')).toBeInTheDocument();
  });

  it('주소의 품목 번호가 이상하면 상세를 조회하지 않는다', async () => {
    const { requests } = renderScreen([itemListRoute()], '?item=abc');

    await screen.findByRole('button', { name: 'SYN-ITEM-01 선택' });

    expect(requests.filter((request) => request.url.pathname.startsWith(`${ITEMS_PATH}/`))).toEqual(
      [],
    );
  });
});

describe('ItemExtendedAttrsScreen — 품목 선택과 원본 구획', () => {
  it('품목을 고르면 주소에 남고 상세를 조회한다', async () => {
    const { requests, history, user } = renderScreen([
      itemListRoute(),
      itemDetailRoute(),
      uomsRoute(),
    ]);

    await selectFirstItem(user);

    await waitFor(() => {
      expect(requestsTo(requests, `${ITEMS_PATH}/1001`)).toHaveLength(1);
    });
    expect(history.search()).toBe('?item=1001');
  });

  it('원본 4열을 값으로 낸다 — 기준 단위는 이름이다', async () => {
    const { user } = renderScreen([itemListRoute(), itemDetailRoute(), uomsRoute()]);

    await selectFirstItem(user);

    const pane = await screen.findByLabelText('품목 원본 정보');
    expect(within(pane).getByLabelText('품목코드')).toHaveTextContent('SYN-ITEM-01');
    await waitFor(() => {
      expect(within(pane).getByLabelText('기준 단위')).toHaveTextContent('SYN-UOM-01');
    });
  });

  it('품목을 고른 뒤 뒤로가기 한 번이면 고르기 전 주소로 돌아온다', async () => {
    const { history, user } = renderScreen([itemListRoute(), itemDetailRoute(), uomsRoute()]);

    await selectFirstItem(user);
    await waitFor(() => {
      expect(history.search()).toBe('?item=1001');
    });

    history.back();

    expect(history.search()).toBe('');
  });

  it('상세 조회 실패에 배너와 다시 시도가 난다', async () => {
    const { requests, user } = renderScreen([
      itemListRoute(),
      errorRoute(`${ITEMS_PATH}/1001`),
      uomsRoute(),
    ]);

    await selectFirstItem(user);

    expect(await screen.findByText('목록을 불러오지 못했습니다')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '다시 시도' }));

    await waitFor(() => {
      expect(requestsTo(requests, `${ITEMS_PATH}/1001`).length).toBeGreaterThan(1);
    });
  });

  it('단위 목록이 잘리면 그 사실을 알린다', async () => {
    const { user } = renderScreen([
      itemListRoute(),
      itemDetailRoute(),
      {
        match: (request) => isGet(request, UOMS_PATH),
        respond: () =>
          jsonResponse({ items: uomFixtures, page: { page: 1, size: 50, total: 999 } }),
      },
    ]);

    await selectFirstItem(user);

    expect(
      await screen.findByText(
        '선택 목록이 일부만 표시됩니다. 찾는 값이 없으면 담당자에게 알려 주세요.',
      ),
    ).toBeInTheDocument();
  });

  it('단위 목록 조회가 실패하면 그 사실을 알린다', async () => {
    const { user } = renderScreen([itemListRoute(), itemDetailRoute(), errorRoute(UOMS_PATH)]);

    await selectFirstItem(user);

    expect(
      await screen.findByText('선택 목록을 불러오지 못했습니다. 지금 저장된 값만 표시됩니다.'),
    ).toBeInTheDocument();
  });
});

describe('ItemExtendedAttrsScreen — 원본 구획에 쓰기 수단이 없다 (M01)', () => {
  it('원본 구획에 폼 컨트롤이 0개다', async () => {
    const { user } = renderScreen([itemListRoute(), itemDetailRoute(), uomsRoute()]);

    await selectFirstItem(user);
    await findOriginContent();

    const pane = itemOriginPane();
    expect(within(pane).queryAllByRole('textbox')).toHaveLength(0);
    expect(within(pane).queryAllByRole('combobox')).toHaveLength(0);
    expect(within(pane).queryAllByRole('checkbox')).toHaveLength(0);
    expect(within(pane).queryAllByRole('switch')).toHaveLength(0);
    expect(within(pane).queryAllByRole('spinbutton')).toHaveLength(0);
  });

  it('원본 구획에 저장 버튼이 없다', async () => {
    const { user } = renderScreen([itemListRoute(), itemDetailRoute(), uomsRoute()]);

    await selectFirstItem(user);
    await findOriginContent();

    expect(within(itemOriginPane()).queryAllByRole('button')).toHaveLength(0);
  });
});

describe('ItemExtendedAttrsScreen — 신규 생성 경로가 없다 (M12)', () => {
  it('화면 어디에서도 품목을 만드는 요청이 나가지 않는다', async () => {
    const { requests, user } = renderScreen([itemListRoute(), itemDetailRoute(), uomsRoute()]);

    await selectFirstItem(user);
    await findOriginContent();

    expect(requests.filter((request) => request.method !== 'GET')).toEqual([]);
  });

  it('좌 목록에 추가 액션이 없다', async () => {
    renderScreen([itemListRoute()]);

    await screen.findByRole('button', { name: 'SYN-ITEM-01 선택' });

    const labels = within(itemListPane())
      .getAllByRole('button')
      .map((button) => button.textContent ?? '');

    expect(labels.some((label) => label.includes('추가'))).toBe(false);
  });
});

describe('ItemExtendedAttrsScreen — 선택 수명 (M07)', () => {
  it('조건을 바꾸면 고른 품목과 쪽이 비워진다', async () => {
    const { history, user } = renderScreen(
      [itemListRoute(), itemDetailRoute(), uomsRoute()],
      '?item=1001&page=3',
    );

    await findOriginContent();

    await user.type(screen.getByRole('searchbox', { name: '품목코드·품목명' }), 'SYN');
    await user.click(screen.getByRole('button', { name: '조회' }));

    await waitFor(() => {
      expect(history.search()).toBe('?q=SYN');
    });
  });

  it('미사용 포함을 켜도 고른 품목이 비워진다', async () => {
    const { history, user } = renderScreen(
      [itemListRoute(), itemDetailRoute(), uomsRoute()],
      '?item=1001',
    );

    await findOriginContent();

    await user.click(screen.getByRole('checkbox', { name: '미사용 포함' }));

    await waitFor(() => {
      expect(history.search()).toBe('?inactive=1');
    });
  });

  it('쪽을 옮기면 고른 품목이 비워진다', async () => {
    const { history, user } = renderScreen(
      [itemListRoute(itemFixtures, { page: 1, size: 2, total: 6 }), itemDetailRoute(), uomsRoute()],
      '?item=1001',
    );

    await findOriginContent();

    await user.click(screen.getByRole('button', { name: '다음' }));

    await waitFor(() => {
      expect(history.search()).toBe('?page=2');
    });
  });

  it('조건을 바꾼 뒤에는 우 칸이 다시 「먼저 고르세요」로 돌아온다', async () => {
    const { user } = renderScreen([itemListRoute(), itemDetailRoute(), uomsRoute()], '?item=1001');

    await findOriginContent();

    await user.click(screen.getByRole('checkbox', { name: '미사용 포함' }));

    expect(await screen.findByText('품목을 선택해 주세요')).toBeInTheDocument();
  });
});

describe('ItemExtendedAttrsScreen — 탭', () => {
  it('만든 탭만 렌더한다', async () => {
    renderScreen([itemListRoute(), itemDetailRoute(), uomsRoute()], '?item=1001');

    await findOriginContent();

    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
      '확장 속성',
      '단위 환산',
      '설비·금형',
    ]);
  });

  it('품목을 고르기 전에는 탭을 렌더하지 않는다', async () => {
    renderScreen([itemListRoute()]);

    await screen.findByRole('button', { name: 'SYN-ITEM-01 선택' });

    expect(screen.queryAllByRole('tab')).toHaveLength(0);
  });

  it('주소의 탭 값이 이상하면 첫 탭으로 떨어진다', async () => {
    renderScreen([itemListRoute(), itemDetailRoute(), uomsRoute()], '?item=1001&tab=bogus');

    expect(await screen.findByRole('tab', { name: '확장 속성' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  it('원본 구획이 탭 밖에 있다', async () => {
    renderScreen([itemListRoute(), itemDetailRoute(), uomsRoute()], '?item=1001');

    await findOriginContent();

    const tabPanel = screen.getByRole('tabpanel', { name: '확장 속성' });
    expect(within(tabPanel).queryByLabelText('품목코드')).not.toBeInTheDocument();
    expect(within(tabPanel).getByRole('region', { name: '확장 속성' })).toBeInTheDocument();
  });
});

const findAttrsPane = async (): Promise<HTMLElement> =>
  screen.findByRole('region', { name: '확장 속성' });

const editAndSave = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole('switch', { name: 'IQC 대상' }));
  await user.click(screen.getByRole('button', { name: '저장' }));
};

const savedBodies = (requests: RecordedRequest[], itemId = 1001): unknown[] =>
  requests
    .filter(
      (request) =>
        request.method === 'PUT' && request.url.pathname === `${ITEMS_PATH}/${String(itemId)}`,
    )
    .map((request) => JSON.parse(request.body) as unknown);

const detailGetCount = (requests: RecordedRequest[], itemId = 1001): number =>
  requests.filter(
    (request) =>
      request.method === 'GET' && request.url.pathname === `${ITEMS_PATH}/${String(itemId)}`,
  ).length;

const FORBIDDEN_TEXT = '이 작업을 수행할 권한이 없습니다. 권한이 필요하면 담당자에게 문의하세요.';
const ERP_SYNC_TEXT =
  '외부 시스템에서 이 항목이 다시 동기화됐습니다. 최신 내용을 불러온 뒤 다시 저장하세요.';
const SHELF_LIFE_REQUIRED_TEXT = '유효기한 관리를 사용하면 유효기한(일)을 입력해 주세요.';

describe('ItemExtendedAttrsScreen — 저장 본문 (M02·M03)', () => {
  it('계약의 확장 키만 실린다', async () => {
    const { requests, user } = renderScreen([
      itemListRoute(),
      itemDetailRoute(),
      uomsRoute(),
      itemSaveRoute(),
    ]);

    await selectFirstItem(user);
    await findAttrsPane();
    await editAndSave(user);

    await waitFor(() => {
      expect(savedBodies(requests)).toHaveLength(1);
    });

    expect(Object.keys(savedBodies(requests)[0] as object).sort()).toEqual(
      [
        'defaultLotStorageUomId',
        'defaultProductionLotSize',
        'defaultPackageUomId',
        'defaultPackageCount',
        'developmentItem',
        'fifoPolicyCode',
        'inspectionRequired',
        'isActive',
        'lotControlled',
        'negativeStockAllowed',
        'nameKo',
        'nameVi',
        'openedShelfLifeHours',
        'serialControlTypeCode',
        'shelfLifeDays',
        'storageConditionCode',
      ].sort(),
    );
  });

  it('원본 4열과 번호를 담지 않는다', async () => {
    const { requests, user } = renderScreen([
      itemListRoute(),
      itemDetailRoute(),
      uomsRoute(),
      itemSaveRoute(),
    ]);

    await selectFirstItem(user);
    await findAttrsPane();
    await editAndSave(user);

    await waitFor(() => {
      expect(savedBodies(requests)).toHaveLength(1);
    });

    const body = savedBodies(requests)[0] as Record<string, unknown>;
    for (const key of ['itemCode', 'itemName', 'itemTypeCode', 'baseUomId', 'itemId']) {
      expect(body).not.toHaveProperty(key);
    }
  });

  it('미사용 품목을 저장해도 미사용 그대로 실린다', async () => {
    const { requests, user } = renderScreen(
      [itemListRoute(), itemDetailRoute(1003), uomsRoute(), itemSaveRoute(1003)],
      '?item=1003',
    );

    await findAttrsPane();
    await editAndSave(user);

    await waitFor(() => {
      expect(savedBodies(requests, 1003)).toHaveLength(1);
    });

    expect(savedBodies(requests, 1003)[0]).toHaveProperty('isActive', false);
  });

  it('사용 중인 품목은 사용 중으로 실린다', async () => {
    const { requests, user } = renderScreen([
      itemListRoute(),
      itemDetailRoute(),
      uomsRoute(),
      itemSaveRoute(),
    ]);

    await selectFirstItem(user);
    await findAttrsPane();
    await editAndSave(user);

    await waitFor(() => {
      expect(savedBodies(requests)).toHaveLength(1);
    });

    expect(savedBodies(requests)[0]).toHaveProperty('isActive', true);
  });
});

describe('ItemExtendedAttrsScreen — 유효기한 (M04·M05)', () => {
  it('토글을 끄고 저장하면 널이 실린다', async () => {
    const { requests, user } = renderScreen([
      itemListRoute(),
      itemDetailRoute(),
      uomsRoute(),
      itemSaveRoute(),
    ]);

    await selectFirstItem(user);
    await findAttrsPane();

    await user.click(screen.getByRole('switch', { name: '유효기한 관리' }));
    await user.click(screen.getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(savedBodies(requests)).toHaveLength(1);
    });

    expect(savedBodies(requests)[0]).toHaveProperty('shelfLifeDays', null);
  });

  it('토글이 켜져 있는데 값을 비우면 요청이 나가지 않고 인라인 오류가 난다', async () => {
    const { requests, user } = renderScreen([
      itemListRoute(),
      itemDetailRoute(),
      uomsRoute(),
      itemSaveRoute(),
    ]);

    await selectFirstItem(user);
    await findAttrsPane();

    await user.clear(screen.getByLabelText('유효기한(일)'));
    await user.click(screen.getByRole('button', { name: '저장' }));

    expect(
      await screen.findByText('유효기한 관리를 사용하면 유효기한(일)을 입력해 주세요.'),
    ).toBeInTheDocument();
    expect(savedBodies(requests)).toHaveLength(0);
  });
});

describe('ItemExtendedAttrsScreen — 저장 헤더 (M14)', () => {
  it('상세 조회가 준 토큰을 If-Match로 되돌려 보낸다', async () => {
    const { requests, user } = renderScreen([
      itemListRoute(),
      itemDetailRoute(),
      uomsRoute(),
      itemSaveRoute(),
    ]);

    await selectFirstItem(user);
    await findAttrsPane();
    await editAndSave(user);

    await waitFor(() => {
      expect(savedBodies(requests)).toHaveLength(1);
    });

    const put = requests.find((request) => request.method === 'PUT')!;
    expect(put.headers.get('If-Match')).toBe('W/"7"');
  });

  it('멱등 키를 요청마다 새로 만든다', async () => {
    const { requests, user } = renderScreen([
      itemListRoute(),
      itemDetailRoute(),
      uomsRoute(),
      itemSaveRoute(),
    ]);

    await selectFirstItem(user);
    await findAttrsPane();
    await editAndSave(user);

    await waitFor(() => {
      expect(savedBodies(requests)).toHaveLength(1);
    });

    await editAndSave(user);

    await waitFor(() => {
      expect(savedBodies(requests)).toHaveLength(2);
    });

    const keys = requests
      .filter((request) => request.method === 'PUT')
      .map((request) => request.headers.get('Idempotency-Key'));

    expect(keys).toHaveLength(2);
    for (const key of keys) {
      expect(key).toMatch(UUID);
    }
    expect(keys[0]).not.toBe(keys[1]);
  });
});

describe('ItemExtendedAttrsScreen — 품목 선택 변경 (§5.4 3행)', () => {
  it('다른 품목으로 옮기면 저장 실패 배너와 인라인 오류가 사라진다', async () => {
    const { user } = renderScreen([
      itemListRoute(),
      itemDetailRoute(),
      itemDetailRoute(1002),
      uomsRoute(),
      itemSaveFailureRoute(403, { code: 'FORBIDDEN', message: '권한 없음' }),
    ]);

    await selectFirstItem(user);
    await findAttrsPane();

    await editAndSave(user);
    await screen.findByText(
      '이 작업을 수행할 권한이 없습니다. 권한이 필요하면 담당자에게 문의하세요.',
    );

    await user.clear(screen.getByLabelText('유효기한(일)'));
    await user.click(screen.getByRole('button', { name: '저장' }));
    await screen.findByText('유효기한 관리를 사용하면 유효기한(일)을 입력해 주세요.');

    await user.click(screen.getByRole('button', { name: 'SYN-ITEM-02 선택' }));

    await waitFor(() => {
      expect(
        screen.queryByText(
          '이 작업을 수행할 권한이 없습니다. 권한이 필요하면 담당자에게 문의하세요.',
        ),
      ).not.toBeInTheDocument();
    });
    expect(
      screen.queryByText('유효기한 관리를 사용하면 유효기한(일)을 입력해 주세요.'),
    ).not.toBeInTheDocument();
  });

  it('같은 품목을 다시 눌러도 저장하지 않은 입력이 남는다', async () => {
    const { user } = renderScreen([itemListRoute(), itemDetailRoute(), uomsRoute()], '?item=1001');

    await findAttrsPane();

    await user.type(screen.getByLabelText('생산 LOT 기본크기'), '9');
    expect(screen.getByLabelText('생산 LOT 기본크기')).toHaveValue(5009);

    await user.click(screen.getByRole('button', { name: 'SYN-ITEM-01 선택' }));

    expect(screen.getByLabelText('생산 LOT 기본크기')).toHaveValue(5009);
    expect(screen.getByRole('button', { name: '저장' })).toBeEnabled();
  });

  it('고친 것이 없으면 같은 품목을 다시 눌러 고르기를 푼다', async () => {
    const { history, user } = renderScreen(
      [itemListRoute(), itemDetailRoute(), uomsRoute()],
      '?item=1001',
    );

    await findAttrsPane();

    await user.click(screen.getByRole('button', { name: 'SYN-ITEM-01 선택' }));

    expect(history.search()).toBe('');
  });

  it('뒤로가기로 품목이 바뀌면 앞 품목의 저장 실패 배너가 따라오지 않는다', async () => {
    const { history, user } = renderScreen(
      [
        itemListRoute(),
        itemDetailRoute(),
        itemDetailRoute(1002),
        uomsRoute(),
        itemSaveFailureRoute(403, { code: 'FORBIDDEN', message: '권한 없음' }),
        itemSaveFailureRoute(403, { code: 'FORBIDDEN', message: '권한 없음' }, 1002),
      ],
      '?item=1001',
    );

    await findAttrsPane();
    await editAndSave(user);
    await screen.findByText(FORBIDDEN_TEXT);

    await user.click(screen.getByRole('button', { name: 'SYN-ITEM-02 선택' }));
    await findAttrsPane();
    await editAndSave(user);
    await screen.findByText(FORBIDDEN_TEXT);

    history.back();

    await waitFor(() => {
      expect(history.search()).toBe('?item=1001');
    });
    await waitFor(() => {
      expect(screen.queryByText(FORBIDDEN_TEXT)).not.toBeInTheDocument();
    });
  });

  it('고른 품목이 그대로면 화면을 다시 그려도 저장하지 않은 입력이 남는다', async () => {
    const { history, user } = renderScreen(
      [itemListRoute(), itemDetailRoute(), uomsRoute()],
      '?item=1001',
    );

    await findAttrsPane();

    await user.type(screen.getByLabelText('생산 LOT 기본크기'), '9');
    await user.type(screen.getByRole('searchbox', { name: '품목코드·품목명' }), 'SYN');

    expect(history.search()).toBe('?item=1001');
    expect(screen.getByLabelText('생산 LOT 기본크기')).toHaveValue(5009);
  });
});

describe('ItemExtendedAttrsScreen — 저장 실패 (M26)', () => {
  const saveAndExpect = async (status: number, body: unknown, expected: string) => {
    const { user } = renderScreen([
      itemListRoute(),
      itemDetailRoute(),
      uomsRoute(),
      itemSaveFailureRoute(status, body),
    ]);

    await selectFirstItem(user);
    await findAttrsPane();
    await editAndSave(user);

    expect(await screen.findByText(expected)).toBeInTheDocument();
  };

  it('외부 재수신 충돌을 공통 문구로 낸다', async () => {
    await saveAndExpect(
      409,
      { conflictCause: 'erpSync', message: '충돌' },
      '외부 시스템에서 이 항목이 다시 동기화됐습니다. 최신 내용을 불러온 뒤 다시 저장하세요.',
    );
  });

  it('다른 사용자와의 충돌을 공통 문구로 낸다', async () => {
    await saveAndExpect(
      409,
      { conflictCause: 'user', message: '충돌' },
      '다른 사용자가 먼저 저장했습니다. 최신 내용을 불러온 뒤 다시 저장하세요.',
    );
  });

  it('권한 없음을 공통 문구로 낸다', async () => {
    await saveAndExpect(
      403,
      { code: 'FORBIDDEN', message: '권한 없음' },
      '이 작업을 수행할 권한이 없습니다. 권한이 필요하면 담당자에게 문의하세요.',
    );
  });

  it('서버 검증 오류를 그 칸 옆에 낸다', async () => {
    const { user } = renderScreen([
      itemListRoute(),
      itemDetailRoute(),
      uomsRoute(),
      itemSaveFailureRoute(400, {
        code: 'VALIDATION_ERROR',
        message: '검증 실패',
        errors: [
          { scope: 'field', field: 'shelfLifeDays', code: 'REQUIRED', message: '서버 검증 문구' },
        ],
      }),
    ]);

    await selectFirstItem(user);
    await findAttrsPane();
    await editAndSave(user);

    expect(await screen.findByText('서버 검증 문구')).toBeInTheDocument();
  });

  it('충돌에만 최신 불러오기를 낸다', async () => {
    const { user } = renderScreen([
      itemListRoute(),
      itemDetailRoute(),
      uomsRoute(),
      itemSaveFailureRoute(403, { code: 'FORBIDDEN', message: '권한 없음' }),
    ]);

    await selectFirstItem(user);
    await findAttrsPane();
    await editAndSave(user);

    await screen.findByText(
      '이 작업을 수행할 권한이 없습니다. 권한이 필요하면 담당자에게 문의하세요.',
    );
    expect(screen.queryByRole('button', { name: '최신 불러오기' })).not.toBeInTheDocument();
  });
});

describe('ItemExtendedAttrsScreen — 저장 성공 (M30)', () => {
  it('성공하면 목록과 상세를 다시 조회한다', async () => {
    const { requests, user } = renderScreen([
      itemListRoute(),
      itemDetailRoute(),
      uomsRoute(),
      itemSaveRoute(),
    ]);

    await selectFirstItem(user);
    await findAttrsPane();

    const detailsBefore = requestsTo(requests, `${ITEMS_PATH}/1001`).filter(
      (request) => request.method === 'GET',
    ).length;

    await editAndSave(user);

    await waitFor(() => {
      const detailsAfter = requestsTo(requests, `${ITEMS_PATH}/1001`).filter(
        (request) => request.method === 'GET',
      ).length;
      expect(detailsAfter).toBeGreaterThan(detailsBefore);
    });
  });

  it('성공하면 저장이 다시 닫힌다 — 고친 것이 없어진다', async () => {
    const { user } = renderScreen([
      itemListRoute(),
      itemDetailRoute(),
      uomsRoute(),
      itemSaveRoute(),
    ]);

    await selectFirstItem(user);
    await findAttrsPane();
    await editAndSave(user);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '저장' })).toBeDisabled();
    });
  });
});

describe('ItemExtendedAttrsScreen — 취소', () => {
  it('고친 값이 기준값으로 돌아온다', async () => {
    const { user } = renderScreen([itemListRoute(), itemDetailRoute(), uomsRoute()], '?item=1001');

    await findAttrsPane();

    await user.type(screen.getByLabelText('생산 LOT 기본크기'), '9');
    expect(screen.getByLabelText('생산 LOT 기본크기')).toHaveValue(5009);

    await user.click(screen.getByRole('button', { name: '취소' }));

    expect(screen.getByLabelText('생산 LOT 기본크기')).toHaveValue(500);
  });

  it('취소한 뒤에는 저장과 취소가 다시 닫힌다', async () => {
    const { user } = renderScreen([itemListRoute(), itemDetailRoute(), uomsRoute()], '?item=1001');

    await findAttrsPane();

    await user.type(screen.getByLabelText('생산 LOT 기본크기'), '9');
    expect(screen.getByRole('button', { name: '저장' })).toBeEnabled();

    await user.click(screen.getByRole('button', { name: '취소' }));

    expect(screen.getByRole('button', { name: '저장' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '취소' })).toBeDisabled();
  });

  it('인라인 오류와 저장 실패 배너가 함께 사라진다', async () => {
    const { user } = renderScreen(
      [
        itemListRoute(),
        itemDetailRoute(),
        uomsRoute(),
        itemSaveFailureRoute(403, { code: 'FORBIDDEN', message: '권한 없음' }),
      ],
      '?item=1001',
    );

    await findAttrsPane();

    await editAndSave(user);
    await screen.findByText(FORBIDDEN_TEXT);

    await user.clear(screen.getByLabelText('유효기한(일)'));
    await user.click(screen.getByRole('button', { name: '저장' }));
    await screen.findByText(SHELF_LIFE_REQUIRED_TEXT);

    await user.click(screen.getByRole('button', { name: '취소' }));

    expect(screen.queryByText(SHELF_LIFE_REQUIRED_TEXT)).not.toBeInTheDocument();
    expect(screen.queryByText(FORBIDDEN_TEXT)).not.toBeInTheDocument();
  });
});

describe('ItemExtendedAttrsScreen — 최신 불러오기', () => {
  it('상세를 한 번 더 받는다', async () => {
    const { requests, user } = renderScreen(
      [
        itemListRoute(),
        itemDetailRoute(),
        uomsRoute(),
        itemSaveFailureRoute(409, { conflictCause: 'erpSync', message: '충돌' }),
      ],
      '?item=1001',
    );

    await findAttrsPane();

    await editAndSave(user);
    await screen.findByText(ERP_SYNC_TEXT);

    const before = detailGetCount(requests);

    await user.click(screen.getByRole('button', { name: '최신 불러오기' }));

    await waitFor(() => {
      expect(detailGetCount(requests)).toBe(before + 1);
    });
  });

  it('배너가 사라진다', async () => {
    const { user } = renderScreen(
      [
        itemListRoute(),
        itemDetailRoute(),
        uomsRoute(),
        itemSaveFailureRoute(409, { conflictCause: 'erpSync', message: '충돌' }),
      ],
      '?item=1001',
    );

    await findAttrsPane();

    await editAndSave(user);
    await screen.findByText(ERP_SYNC_TEXT);

    await user.click(screen.getByRole('button', { name: '최신 불러오기' }));

    await waitFor(() => {
      expect(screen.queryByText(ERP_SYNC_TEXT)).not.toBeInTheDocument();
    });
  });
});

const findUomConversionPane = async (): Promise<HTMLElement> => {
  const pane = await screen.findByRole('region', { name: '단위 환산' });

  await waitFor(() => {
    expect(
      within(pane).queryByRole('status', { name: '단위 환산을 불러오는 중' }),
    ).not.toBeInTheDocument();
  });

  return pane;
};

const uomConversionBodies = (requests: RecordedRequest[], itemId = 1001): unknown[] =>
  requests
    .filter(
      (request) => request.method === 'PUT' && request.url.pathname === uomConversionsPath(itemId),
    )
    .map((request) => JSON.parse(request.body) as unknown);

const uomConversionPuts = (requests: RecordedRequest[], itemId = 1001): RecordedRequest[] =>
  requests.filter(
    (request) => request.method === 'PUT' && request.url.pathname === uomConversionsPath(itemId),
  );

const addUomConversionRow = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole('button', { name: '환산 추가' }));

  const dialog = screen.getByRole('dialog');

  await user.click(within(dialog).getByLabelText('변환 전 단위'));
  await user.click(screen.getByRole('option', { name: 'SYN-UOM-01 · 합성 단위 A' }));

  await user.click(within(dialog).getByLabelText('변환 후 단위'));
  await user.click(screen.getByRole('option', { name: 'SYN-UOM-03 · 합성 단위 C' }));

  await user.type(within(dialog).getByLabelText('환산 비율'), '1.5');
  await pickDate(user, within(dialog).getByLabelText('유효 시작'), '2026-05-01');

  await user.click(within(dialog).getByRole('button', { name: '확인' }));
};

const uomConversionRowCount = (pane: HTMLElement): number =>
  within(pane).getAllByRole('row').length - 1;

describe('ItemExtendedAttrsScreen — 부속 조회 시점', () => {
  it('확장 속성 탭에서는 부속을 조회하지 않는다', async () => {
    const { requests } = renderScreen(subsidiaryRoutes(), '?item=1001');

    await findOriginContent();

    expect(requestsTo(requests, uomConversionsPath())).toHaveLength(0);
  });

  it('품목을 고르기 전에는 부속 탭 주소여도 조회하지 않는다', async () => {
    const { requests } = renderScreen(subsidiaryRoutes(), '?tab=uom');

    await screen.findByRole('button', { name: 'SYN-ITEM-01 선택' });

    expect(requestsTo(requests, uomConversionsPath())).toHaveLength(0);
    expect(requestsTo(requests, uomConversionsPath(0))).toHaveLength(0);
  });

  it('단위 환산 탭에 들어가면 단위 환산을 조회한다', async () => {
    const { requests } = renderScreen(subsidiaryRoutes(), '?item=1001&tab=uom');

    await findUomConversionPane();

    await waitFor(() => {
      expect(requestsTo(requests, uomConversionsPath())).toHaveLength(1);
    });
  });

  it('탭을 옮겨도 단위 환산을 다시 받지 않는다', async () => {
    const { requests, user } = renderScreen(subsidiaryRoutes(), '?item=1001&tab=uom');

    await findUomConversionPane();
    await waitFor(() => {
      expect(requestsTo(requests, uomConversionsPath())).toHaveLength(1);
    });

    await user.click(screen.getByRole('tab', { name: '설비·금형' }));
    await user.click(screen.getByRole('tab', { name: '단위 환산' }));

    expect(requestsTo(requests, uomConversionsPath())).toHaveLength(1);
  });
});

describe('ItemExtendedAttrsScreen — 단위 환산 · 설비·금형 탭', () => {
  it('부속 정보 탭 없이 세 탭이 한 줄에 있다', async () => {
    renderScreen(subsidiaryRoutes(), '?item=1001&tab=uom');

    await findUomConversionPane();

    const tabs = screen.getAllByRole('tab').map((tab) => tab.textContent);
    expect(tabs).toEqual(expect.arrayContaining(['확장 속성', '단위 환산', '설비·금형']));
    expect(tabs).not.toContain('부속 정보');
  });

  it('기본 탭은 주소에 쓰지 않고, 다른 탭은 주소에 남는다', async () => {
    const { history, user } = renderScreen(subsidiaryRoutes(), '?item=1001&tab=uom');

    await findUomConversionPane();
    expect(history.search()).toBe('?item=1001&tab=uom');

    await user.click(screen.getByRole('tab', { name: '설비·금형' }));

    await waitFor(() => {
      expect(history.search()).toBe('?item=1001&tab=res');
    });
  });

  it('옛 부속 정보 주소는 확장 속성 탭으로 떨어진다', async () => {
    renderScreen(subsidiaryRoutes(), '?item=1001&tab=sub&sub=uom');

    expect(await screen.findByRole('tab', { name: '확장 속성' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  it('조건을 바꿔도 탭이 남는다', async () => {
    const { history, user } = renderScreen(subsidiaryRoutes(), '?item=1001&tab=res');

    await findOriginContent();

    await user.click(screen.getByRole('checkbox', { name: '미사용 포함' }));

    await waitFor(() => {
      expect(history.search()).toBe('?tab=res&inactive=1');
    });
  });
});

describe('ItemExtendedAttrsScreen — 탭 변경이 아무것도 비우지 않는다 (M09)', () => {
  it('탭을 옮겨도 고른 품목과 조건이 그대로다', async () => {
    const { history, user } = renderScreen(subsidiaryRoutes(), '?q=SYN&item=1001');

    await findOriginContent();

    await user.click(screen.getByRole('tab', { name: '단위 환산' }));

    await waitFor(() => {
      expect(history.search()).toBe('?q=SYN&item=1001&tab=uom');
    });
    expect(await screen.findByLabelText('품목코드')).toHaveTextContent('SYN-ITEM-01');
  });

  it('탭을 옮겨도 확장 폼의 저장하지 않은 입력이 남는다', async () => {
    const { user } = renderScreen(subsidiaryRoutes(), '?item=1001');

    await findAttrsPane();

    await user.type(screen.getByLabelText('생산 LOT 기본크기'), '9');

    await user.click(screen.getByRole('tab', { name: '단위 환산' }));
    await findUomConversionPane();
    await user.click(screen.getByRole('tab', { name: '확장 속성' }));

    expect(await screen.findByLabelText('생산 LOT 기본크기')).toHaveValue(5009);
  });

  it('탭을 옮겨도 저장 실패 배너가 남는다', async () => {
    const { user } = renderScreen(
      [
        ...subsidiaryRoutes(),
        itemSaveFailureRoute(403, { code: 'FORBIDDEN', message: '권한 없음' }),
      ],
      '?item=1001',
    );

    await findAttrsPane();
    await editAndSave(user);
    await screen.findByText(FORBIDDEN_TEXT);

    await user.click(screen.getByRole('tab', { name: '단위 환산' }));
    await findUomConversionPane();
    await user.click(screen.getByRole('tab', { name: '확장 속성' }));

    expect(await screen.findByText(FORBIDDEN_TEXT)).toBeInTheDocument();
  });
});

describe('ItemExtendedAttrsScreen — 초안 수명 (M10·C12)', () => {
  it('탭을 떠났다 돌아와도 만든 줄이 남는다', async () => {
    const { user } = renderScreen(subsidiaryRoutes(), '?item=1001&tab=uom');

    const pane = await findUomConversionPane();
    const before = uomConversionRowCount(pane);
    await addUomConversionRow(user);

    expect(uomConversionRowCount(pane)).toBe(before + 1);

    await user.click(screen.getByRole('tab', { name: '확장 속성' }));
    await findAttrsPane();
    await user.click(screen.getByRole('tab', { name: '단위 환산' }));

    expect(uomConversionRowCount(await findUomConversionPane())).toBe(before + 1);
  });

  it('하위 탭을 떠났다 돌아와도 만든 줄이 남는다', async () => {
    const { user } = renderScreen(subsidiaryRoutes(), '?item=1001&tab=uom');

    const pane = await findUomConversionPane();
    const before = uomConversionRowCount(pane);
    await addUomConversionRow(user);

    await user.click(screen.getByRole('tab', { name: '설비·금형' }));
    await user.click(screen.getByRole('tab', { name: '단위 환산' }));

    expect(uomConversionRowCount(await findUomConversionPane())).toBe(before + 1);
  });

  it('품목을 바꾸면 초안이 비워진다 (M08)', async () => {
    const { user } = renderScreen(
      [...subsidiaryRoutes(), uomConversionsRoute([], 1002)],
      '?item=1001&tab=uom',
    );

    await findUomConversionPane();
    await addUomConversionRow(user);

    await user.click(screen.getByRole('button', { name: 'SYN-ITEM-02 선택' }));

    await waitFor(() => {
      expect(screen.getByText('등록된 단위 환산이 없습니다')).toBeInTheDocument();
    });
  });

  it('품목이 바뀌면 열려 있던 편집 창이 닫힌다 (M08)', async () => {
    const { history, user } = renderScreen(
      [...subsidiaryRoutes(), uomConversionsRoute([], 1002)],
      '?item=1002&tab=uom',
    );

    await findUomConversionPane();
    await user.click(screen.getByRole('button', { name: 'SYN-ITEM-01 선택' }));

    await findUomConversionPane();
    await user.click(screen.getByRole('button', { name: '환산 추가' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    history.back();

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(screen.queryByLabelText('변환 전 단위')).not.toBeInTheDocument();
  });

  it('뒤로가기로 품목이 바뀌어도 초안이 따라오지 않는다 (M08)', async () => {
    const { history, user } = renderScreen(
      [...subsidiaryRoutes(), uomConversionsRoute([], 1002)],
      '?item=1002&tab=uom',
    );

    await findUomConversionPane();
    await screen.findByText('등록된 단위 환산이 없습니다');

    await user.click(screen.getByRole('button', { name: 'SYN-ITEM-01 선택' }));
    await findUomConversionPane();
    await addUomConversionRow(user);

    history.back();

    await waitFor(() => {
      expect(history.search()).toBe('?item=1002&tab=uom');
    });
    await waitFor(() => {
      expect(screen.getByText('등록된 단위 환산이 없습니다')).toBeInTheDocument();
    });
  });
});

describe('ItemExtendedAttrsScreen — 단위 환산 치환 (M15~M18)', () => {
  it('치환 본문에 서버 식별자와 itemId가 없다 (M15·M16)', async () => {
    const { requests, user } = renderScreen(
      [...subsidiaryRoutes(), uomConversionSaveRoute()],
      '?item=1001&tab=uom',
    );

    const pane = await findUomConversionPane();
    await addUomConversionRow(user);
    await user.click(within(pane).getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(uomConversionBodies(requests)).toHaveLength(1);
    });

    const body = uomConversionBodies(requests)[0] as { conversions: Record<string, unknown>[] };
    expect(body.conversions).toHaveLength(3);

    for (const conversion of body.conversions) {
      expect(Object.keys(conversion).sort()).toEqual([
        'conversionRate',
        'effectiveFrom',
        'effectiveTo',
        'fromUomId',
        'toUomId',
      ]);
    }
    expect(uomConversionPuts(requests)[0]?.body).not.toContain('itemId');
  });

  it('치환 저장이 1회이고 목록 조회의 ETag를 If-Match로 되돌려 보낸다', async () => {
    const { requests, user } = renderScreen(
      [...subsidiaryRoutes(), uomConversionSaveRoute()],
      '?item=1001&tab=uom',
    );

    const pane = await findUomConversionPane();
    await addUomConversionRow(user);
    await user.click(within(pane).getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(uomConversionPuts(requests)).toHaveLength(1);
    });

    const put = uomConversionPuts(requests)[0]!;
    expect(put.url.pathname).toBe('/mdm/items/1001/uom-conversions');
    expect(put.headers.get('If-Match')).toBe('W/"2"');
    expect(put.headers.get('Idempotency-Key')).toMatch(UUID);
  });

  it('행을 전부 지우면 빈 배열을 보낸다 (M18)', async () => {
    const { requests, user } = renderScreen(
      [...subsidiaryRoutes(), uomConversionSaveRoute([])],
      '?item=1001&tab=uom',
    );

    const pane = await findUomConversionPane();

    for (const button of within(pane).getAllByRole('button', { name: /환산 삭제$/ })) {
      await user.click(button);
    }
    expect(within(pane).getByText('등록된 단위 환산이 없습니다')).toBeInTheDocument();

    await user.click(within(pane).getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(uomConversionBodies(requests)).toHaveLength(1);
    });

    expect(uomConversionBodies(requests)[0]).toEqual({ conversions: [] });
  });

  it('소수점 여덟 자리가 본문까지 그대로 간다', async () => {
    const { requests, user } = renderScreen(
      [...subsidiaryRoutes(), uomConversionSaveRoute()],
      '?item=1001&tab=uom',
    );

    const pane = await findUomConversionPane();
    await user.click(within(pane).getAllByRole('button', { name: /환산 수정$/ })[1]!);
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '확인' }));
    await user.click(within(pane).getAllByRole('button', { name: /환산 삭제$/ })[0]!);
    await user.click(within(pane).getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(uomConversionBodies(requests)).toHaveLength(1);
    });

    const body = uomConversionBodies(requests)[0] as { conversions: { conversionRate: number }[] };
    expect(body.conversions[0]?.conversionRate).toBe(0.00012345);
  });

  it('아주 작은 환산 비율이 표와 본문에서 값을 잃지 않는다', async () => {
    const { requests, user } = renderScreen(
      [
        ...subsidiaryRoutes({
          uomConversions: uomConversionsRoute([
            { ...uomConversionFixtures[0]!, itemUomConversionId: 4009, conversionRate: 1e-8 },
            uomConversionFixtures[1]!,
          ]),
        }),
        uomConversionSaveRoute(),
      ],
      '?item=1001&tab=uom',
    );

    const pane = await findUomConversionPane();

    expect(within(pane).getByText('0.00000001')).toBeInTheDocument();
    expect(within(pane).queryByText('1e-8')).not.toBeInTheDocument();

    await user.click(within(pane).getAllByRole('button', { name: /환산 삭제$/ })[1]!);
    await user.click(within(pane).getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(uomConversionBodies(requests)).toHaveLength(1);
    });

    const body = uomConversionBodies(requests)[0] as { conversions: { conversionRate: number }[] };
    expect(body.conversions).toHaveLength(1);
    expect(body.conversions[0]?.conversionRate).toBe(1e-8);
  });

  it('창의 확인만으로는 요청이 나가지 않는다', async () => {
    const { requests, user } = renderScreen(
      [...subsidiaryRoutes(), uomConversionSaveRoute()],
      '?item=1001&tab=uom',
    );

    await findUomConversionPane();
    await addUomConversionRow(user);

    expect(uomConversionPuts(requests)).toHaveLength(0);
  });

  it('취소하면 만든 줄이 사라지고 저장이 다시 닫힌다', async () => {
    const { user } = renderScreen(subsidiaryRoutes(), '?item=1001&tab=uom');

    const pane = await findUomConversionPane();
    await addUomConversionRow(user);
    expect(within(pane).getAllByRole('row')).toHaveLength(4);

    await user.click(within(pane).getByRole('button', { name: '취소' }));

    expect(within(pane).getAllByRole('row')).toHaveLength(3);
    expect(within(pane).getByRole('button', { name: '저장' })).toBeDisabled();
  });

  it('성공하면 목록을 다시 조회한다', async () => {
    const { requests, user } = renderScreen(
      [...subsidiaryRoutes(), uomConversionSaveRoute()],
      '?item=1001&tab=uom',
    );

    const pane = await findUomConversionPane();
    await waitFor(() => {
      expect(requestsTo(requests, uomConversionsPath())).toHaveLength(1);
    });

    await addUomConversionRow(user);
    await user.click(within(pane).getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(
        requestsTo(requests, uomConversionsPath()).filter((r) => r.method === 'GET'),
      ).toHaveLength(2);
    });
  });
});

describe('ItemExtendedAttrsScreen — 단위 환산 치환도 확장 속성처럼 잠금 토큰에 매인다 (client#602)', () => {
  const tokenlessRoutes = (): StubRoute[] => [
    itemListRoute(),
    itemDetailByIdRoute({ withEtag: false }),
    uomsRoute(),
    uomConversionsRoute(uomConversionFixtures, 1001, { withEtag: false }),
    uomConversionSaveRoute(),
  ];

  it('목록 조회에 잠금 토큰이 없으면 단위 환산 저장이 나가지 않는다', async () => {
    const { requests, user } = renderScreen(tokenlessRoutes(), '?item=1001&tab=uom');

    const pane = await findUomConversionPane();
    await addUomConversionRow(user);
    await user.click(within(pane).getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(uomConversionPuts(requests)).toHaveLength(0);
    });
    expect(
      await screen.findByText('최신 정보를 불러오는 중입니다. 잠시 뒤 다시 저장하세요.'),
    ).toBeInTheDocument();
  });

  it('상세에 잠금 토큰이 없으면 확장 속성 저장은 나가지 않는다', async () => {
    const { requests, user } = renderScreen([...tokenlessRoutes(), itemSaveRoute()], '?item=1001');

    await findAttrsPane();
    await editAndSave(user);

    await waitFor(() => {
      expect(savedBodies(requests)).toHaveLength(0);
    });
    expect(
      await screen.findByText('최신 정보를 불러오는 중입니다. 잠시 뒤 다시 저장하세요.'),
    ).toBeInTheDocument();
  });
});

describe('ItemExtendedAttrsScreen — 선택 목록 안내의 주인 (F1)', () => {
  const failingUomsRoute = (): StubRoute => ({
    match: (request) => isGet(request, UOMS_PATH),
    respond: () => jsonResponse({ message: '조회에 실패했습니다' }, { status: 500 }),
  });

  const routesWithFailingUoms = (): StubRoute[] => [
    itemListRoute(),
    itemDetailByIdRoute(),
    failingUomsRoute(),
    uomConversionsRoute(),
  ];

  const LOAD_FAILED_TEXT = '선택 목록을 불러오지 못했습니다. 지금 저장된 값만 표시됩니다.';

  it('단위 환산 하위 탭에서도 안내가 하나뿐이다', async () => {
    renderScreen(routesWithFailingUoms(), '?item=1001&tab=uom');

    await findUomConversionPane();

    expect(await screen.findAllByText(LOAD_FAILED_TEXT)).toHaveLength(1);
  });

  it.each([
    ['확장 속성', '?item=1001'],
    ['설비·금형', '?item=1001&tab=res'],
  ])('%s 에서도 안내가 하나 보인다', async (_name, search) => {
    renderScreen(routesWithFailingUoms(), search);

    expect(await screen.findAllByText(LOAD_FAILED_TEXT)).toHaveLength(1);
  });
});

interface BomRouteOverrides {
  itemDetail?: StubRoute;
  bomList?: StubRoute;
}

const bomRoutes = (overrides: BomRouteOverrides = {}): StubRoute[] => [
  itemListRoute(),
  overrides.itemDetail ?? itemDetailByIdRoute(),
  uomsRoute(),
  overrides.bomList ?? bomListRoute(),
];

const findBomListPane = async (): Promise<HTMLElement> => {
  const pane = await screen.findByRole('region', { name: 'BOM 목록' });

  await waitFor(() => {
    expect(
      within(pane).queryByRole('status', { name: 'BOM을 불러오는 중' }),
    ).not.toBeInTheDocument();
  });

  return pane;
};

const bomWrites = (requests: RecordedRequest[]): RecordedRequest[] =>
  requests.filter(
    (request) => request.method !== 'GET' && request.url.pathname.startsWith(BOMS_PATH),
  );

const bomListGets = (requests: RecordedRequest[]): RecordedRequest[] =>
  requests.filter((request) => request.method === 'GET' && request.url.pathname === BOMS_PATH);

interface BomDetailRouteOverrides extends BomRouteOverrides {
  components?: StubRoute;
  routings?: StubRoute;
  routingOperations?: StubRoute;
}

const bomDetailRoutes = (overrides: BomDetailRouteOverrides = {}): StubRoute[] => [
  ...bomRoutes(overrides),
  overrides.components ?? bomComponentsRoute(),
  overrides.routings ?? routingsRoute(),
  overrides.routingOperations ?? routingOperationsRoute(),
  processesRoute(),
];

const findBomDetailPane = (): Promise<HTMLElement> =>
  screen.findByRole('region', { name: 'BOM 정보' });

const findBomComponentPane = async (): Promise<HTMLElement> => {
  const pane = await screen.findByRole('region', { name: '구성품' });

  await waitFor(() => {
    expect(
      within(pane).queryByRole('status', { name: '구성품을 불러오는 중' }),
    ).not.toBeInTheDocument();
  });

  return pane;
};

const openFirstBom = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole('button', { name: 'SYN-BOM-01 · Rev 1 구성품 보기' }));

  return findBomComponentPane();
};

const componentGets = (requests: RecordedRequest[], bomId = 2001): RecordedRequest[] =>
  requests.filter(
    (request) => request.method === 'GET' && request.url.pathname === componentsPath(bomId),
  );

const anyComponentGets = (requests: RecordedRequest[]): RecordedRequest[] =>
  requests.filter(
    (request) =>
      request.method === 'GET' && /^\/planning\/boms\/\d+\/components$/.test(request.url.pathname),
  );

const routingOperationGets = (requests: RecordedRequest[]): RecordedRequest[] =>
  requests.filter(
    (request) =>
      request.method === 'GET' &&
      /^\/planning\/routings\/\d+\/operations$/.test(request.url.pathname),
  );

const bomListByCodeRoute = (): StubRoute => ({
  match: (request) => isGet(request, BOMS_PATH),
  respond: (request) => {
    const bomCode = new URL(request.url).searchParams.get('bomCode');

    return jsonResponse({
      items:
        bomCode === null ? bomFixtures : bomFixtures.filter((row) => row.bomCode.includes(bomCode)),
    });
  },
});

describe('ItemExtendedAttrsScreen — 원본 구획의 품목유형 이름', () => {
  it('품목유형을 코드 그룹의 이름으로 내고 미사용 유형도 받는다', async () => {
    const { requests } = renderScreen(
      [itemListRoute(), itemDetailRoute(), uomsRoute()],
      '?item=1001',
    );

    await findOriginContent();

    await waitFor(() => {
      expect(within(itemOriginPane()).getByLabelText('품목유형')).toHaveTextContent('완제품');
    });
    expect(
      codeValueGets(requests, 'ITEM_TYPE').some(
        (request) => request.url.searchParams.get('includeInactive') === 'true',
      ),
    ).toBe(true);
  });

  it('유형 목록 조회가 실패하면 코드 그대로 낸다', async () => {
    const { requests } = renderScreen(
      [itemListRoute(), itemDetailRoute(), uomsRoute(), errorRoute(CODE_VALUES_PATH)],
      '?item=1001',
    );

    await findOriginContent();
    await waitFor(() => {
      expect(
        codeValueGets(requests, 'ITEM_TYPE').some(
          (request) => request.url.searchParams.get('includeInactive') === 'true',
        ),
      ).toBe(true);
    });

    expect(within(itemOriginPane()).getByLabelText('품목유형')).toHaveTextContent('FINISHED');
  });
});

describe('ItemExtendedAttrsScreen — MES 구분', () => {
  it('원본 사실 칸에 코드 그룹의 이름으로 낸다', async () => {
    const { requests } = renderScreen(
      [itemListRoute(), itemDetailRoute(), uomsRoute()],
      '?item=1001',
    );

    await findAttrsPane();

    await waitFor(() => {
      expect(within(itemOriginPane()).getByLabelText('MES 구분')).toHaveTextContent('합성 구분 A');
    });
    expect(codeValueGets(requests, 'MES_CATEGORY')).toHaveLength(1);
  });

  it('저장 본문에 싣지 않는다 — 편집 계약에 자리가 없다', async () => {
    const { requests, user } = renderScreen(
      [itemListRoute(), itemDetailRoute(), uomsRoute(), itemSaveRoute()],
      '?item=1001',
    );

    await findAttrsPane();
    await editAndSave(user);

    await waitFor(() => {
      expect(savedBodies(requests)).toHaveLength(1);
    });
    expect(savedBodies(requests)[0]).not.toHaveProperty('mesCategoryCode');
  });
});

const componentDetailPath = (bomId: number, bomComponentId: number): string =>
  `${componentsPath(bomId)}/${String(bomComponentId)}`;

const componentDetailRoute = ({ withEtag = true } = {}): StubRoute => ({
  match: (request) =>
    request.method === 'GET' &&
    /^\/planning\/boms\/\d+\/components\/\d+$/.test(new URL(request.url).pathname),
  respond: (request) => {
    const bomComponentId = Number(new URL(request.url).pathname.split('/').pop());
    const component = bomComponentFixtures.find((row) => row.bomComponentId === bomComponentId);

    if (component === undefined)
      return jsonResponse({ message: '없는 구성품입니다' }, { status: 404 });

    return jsonResponse(
      {
        bomComponent: component,
        editability: { codeEditable: false, reason: 'RECEIVED_FROM_ERP', referenceCount: 0 },
      },
      withEtag ? { headers: { ETag: 'W/"3"' } } : {},
    );
  },
});

const componentSaveRoute = (): StubRoute => ({
  match: (request) =>
    request.method === 'PUT' &&
    /^\/planning\/boms\/\d+\/components\/\d+$/.test(new URL(request.url).pathname),
  respond: (request) => {
    const bomComponentId = Number(new URL(request.url).pathname.split('/').pop());

    return jsonResponse(
      bomComponentFixtures.find((row) => row.bomComponentId === bomComponentId),
      { headers: { ETag: 'W/"4"' } },
    );
  },
});

const componentSaveFailureRoute = (status: number, body: unknown): StubRoute => ({
  match: (request) =>
    request.method === 'PUT' &&
    /^\/planning\/boms\/\d+\/components\/\d+$/.test(new URL(request.url).pathname),
  respond: () => jsonResponse(body, { status }),
});

interface ComponentEditRouteOverrides extends BomDetailRouteOverrides {
  componentDetail?: StubRoute;
}

const componentEditRoutes = (overrides: ComponentEditRouteOverrides = {}): StubRoute[] => [
  ...bomDetailRoutes(overrides),
  overrides.componentDetail ?? componentDetailRoute(),
];

const componentDetailGets = (
  requests: RecordedRequest[],
  bomId = 2001,
  bomComponentId = 7001,
): RecordedRequest[] =>
  requests.filter(
    (request) =>
      request.method === 'GET' &&
      request.url.pathname === componentDetailPath(bomId, bomComponentId),
  );

const componentPuts = (requests: RecordedRequest[]): RecordedRequest[] =>
  requests.filter(
    (request) =>
      request.method === 'PUT' &&
      /^\/planning\/boms\/\d+\/components\/\d+$/.test(request.url.pathname),
  );

const componentBodies = (requests: RecordedRequest[]): Record<string, unknown>[] =>
  componentPuts(requests).map((request) => JSON.parse(request.body) as Record<string, unknown>);

const openComponentDialog = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(
    screen.getByRole('button', { name: '1. SYN-ITEM-02 · 합성 품목 B 확장 열 수정' }),
  );

  return screen.findByRole('dialog');
};

const wholeScreenRoutes = (): StubRoute[] => [...componentEditRoutes(), uomConversionsRoute()];

const walkWholeScreen = async (user: ReturnType<typeof userEvent.setup>) => {
  await findOriginContent();
  await findAttrsPane();

  await user.click(screen.getByRole('tab', { name: '단위 환산' }));
  await findUomConversionPane();
};

describe('ItemExtendedAttrsScreen — 화면 전체', () => {
  it('세 탭을 모두 돌아도 품목을 새로 만드는 요청이 0회다 (C04)', async () => {
    const { requests, user } = renderScreen(wholeScreenRoutes(), '?item=1001');

    await walkWholeScreen(user);

    expect(requests.filter((request) => request.method === 'POST')).toHaveLength(0);
  });

  it.each([
    ['확장 속성', '?item=1001'],
    ['단위 환산', '?item=1001&tab=uom'],
  ])('%s 탭에서도 원본 구획에 쓰기 수단이 없다 (M01)', async (_name, search) => {
    renderScreen(wholeScreenRoutes(), search);

    await findOriginContent();

    const origin = itemOriginPane();
    expect(within(origin).queryAllByRole('textbox')).toHaveLength(0);
    expect(within(origin).queryAllByRole('combobox')).toHaveLength(0);
    expect(within(origin).queryAllByRole('switch')).toHaveLength(0);
    expect(within(origin).queryAllByRole('button')).toHaveLength(0);
  });

  it('주소 한 벌이 조건·탭·하위 탭·선택을 모두 되살린다', async () => {
    const { requests } = renderScreen(wholeScreenRoutes(), '?tab=uom&q=SYN&inactive=1&item=1001');

    await findUomConversionPane();

    const list = requestsTo(requests, ITEMS_PATH)[0]!;
    expect(list.url.searchParams.get('q')).toBe('SYN');
    expect(list.url.searchParams.get('includeInactive')).toBe('true');

    expect(screen.getByRole('tab', { name: '단위 환산' })).toHaveAttribute('aria-selected', 'true');
    expect(within(itemOriginPane()).getByLabelText('품목코드')).toHaveTextContent('SYN-ITEM-01');
  });

  it('주소의 품목 유형을 itemTypeCode 로 보내고 선택칸은 코드 그룹의 이름을 낸다', async () => {
    const { requests } = renderScreen([itemListRoute()], '?type=FINISHED');

    await screen.findByRole('button', { name: 'SYN-ITEM-01 선택' });

    const list = requestsTo(requests, ITEMS_PATH)[0]!;
    expect(list.url.searchParams.get('itemTypeCode')).toBe('FINISHED');
    await waitFor(() => {
      expect(codeValueGets(requests, 'ITEM_TYPE')).toHaveLength(1);
    });
    await waitFor(() => {
      expect(typeSelect()).toHaveTextContent('완제품');
    });
  });

  it('유형 목록에 없는 코드는 선택칸에 코드 그대로 낸다', async () => {
    const { requests } = renderScreen([itemListRoute()], '?type=SYN-TYPE-X');

    await screen.findByRole('button', { name: 'SYN-ITEM-01 선택' });
    await waitFor(() => {
      expect(codeValueGets(requests, 'ITEM_TYPE')).toHaveLength(1);
    });

    expect(typeSelect()).toHaveTextContent('SYN-TYPE-X');
  });

  it('유형 목록 조회가 실패하면 선택칸에 코드 그대로 낸다', async () => {
    const { requests } = renderScreen(
      [itemListRoute(), errorRoute(CODE_VALUES_PATH)],
      '?type=FINISHED',
    );

    await screen.findByRole('button', { name: 'SYN-ITEM-01 선택' });
    await waitFor(() => {
      expect(codeValueGets(requests, 'ITEM_TYPE')).toHaveLength(1);
    });

    expect(typeSelect()).toHaveTextContent('FINISHED');
  });
});

const RESOURCE_MAPS_PATH = '/mdm/item-resource-maps';

const paged = (items: unknown[]) => ({ items, page: { page: 1, size: 200, total: items.length } });

const resourceMapRoutes = (rows = itemResourceMapFixtures): StubRoute[] => [
  ...subsidiaryRoutes(),
  processesRoute(),
  {
    match: (request) => isGet(request, '/mdm/plants'),
    respond: () =>
      jsonResponse(
        paged([
          { plantId: 9001, plantCode: 'SYN-PLANT-01', plantName: '합성 공장', isActive: true },
        ]),
      ),
  },
  {
    match: (request) => isGet(request, '/mdm/equipments'),
    respond: () =>
      jsonResponse(
        paged([
          {
            equipmentId: 8001,
            plantId: 9001,
            equipmentCode: 'SYN-EQ-01',
            equipmentName: '합성 설비 A',
            productionLineId: null,
            isActive: true,
          },
        ]),
      ),
  },
  {
    match: (request) => isGet(request, '/mdm/molds'),
    respond: () =>
      jsonResponse(
        paged([
          {
            moldId: 8501,
            plantId: 9001,
            moldCode: 'SYN-MOLD-01',
            moldName: '합성 금형 A',
            isActive: true,
          },
          {
            moldId: 8503,
            plantId: 9001,
            moldCode: 'SYN-MOLD-03',
            moldName: '합성 금형 C',
            isActive: true,
          },
        ]),
      ),
  },
  {
    match: (request) => isGet(request, RESOURCE_MAPS_PATH),
    respond: () => jsonResponse({ items: rows }),
  },
  {
    match: (request) =>
      request.method === 'POST' && new URL(request.url).pathname === RESOURCE_MAPS_PATH,
    respond: () => jsonResponse(itemResourceMapFixtures[1], { status: 201 }),
  },
  {
    match: (request) =>
      request.method === 'PUT' &&
      new URL(request.url).pathname.startsWith(`${RESOURCE_MAPS_PATH}/`),
    respond: () => jsonResponse(itemResourceMapFixtures[0], { headers: { ETag: '4' } }),
  },
];

const resourceMapWrites = (requests: RecordedRequest[], method: 'POST' | 'PUT') =>
  requests.filter(
    (request) => request.method === method && request.url.pathname.startsWith(RESOURCE_MAPS_PATH),
  );

const findResourceMapPane = () => screen.findByRole('region', { name: '설비·금형' });

const pickMold = async (
  user: ReturnType<typeof userEvent.setup>,
  dialog: HTMLElement,
  code: string,
): Promise<void> => {
  await user.click(within(dialog).getByLabelText('금형'));
  const picker = await screen.findByRole('dialog', { name: '금형 선택' });
  await user.click(await within(picker).findByRole('checkbox', { name: code }));
  await user.click(within(picker).getByRole('button', { name: '선택' }));
};

describe('ItemExtendedAttrsScreen — 설비·금형 매핑', () => {
  it('하위 탭에 「설비·금형」이 있다', async () => {
    renderScreen(subsidiaryRoutes(), '?item=1001&tab=uom');

    expect(await screen.findByRole('tab', { name: '설비·금형' })).toBeInTheDocument();
  });

  it('다른 하위 탭에서는 매핑을 조회하지 않는다', async () => {
    const { requests } = renderScreen(subsidiaryRoutes(), '?item=1001&tab=uom');

    await screen.findByRole('region', { name: '단위 환산' });

    expect(requests.some((request) => request.url.pathname === RESOURCE_MAPS_PATH)).toBe(false);
  });

  it('하나뿐인 공장으로 사용 중지한 줄까지 조회해 표에 낸다', async () => {
    const { requests } = renderScreen(resourceMapRoutes(), '?item=1001&tab=res');

    const pane = await findResourceMapPane();
    expect(await within(pane).findByText('SYN-EQ-01 · 합성 설비 A')).toBeInTheDocument();

    const get = requests.find((request) => request.url.pathname === RESOURCE_MAPS_PATH)!;
    expect(Object.fromEntries(get.url.searchParams)).toEqual({
      itemId: '1001',
      plantId: '9001',
      includeInactive: 'true',
    });
  });

  it('등록은 POST 한 번이고 공장·품목을 싣고 If-Match가 없다', async () => {
    const { requests, user } = renderScreen(resourceMapRoutes([]), '?item=1001&tab=res');

    const pane = await findResourceMapPane();
    await within(pane).findByText('등록된 설비·금형이 없습니다');
    await user.click(within(pane).getByRole('button', { name: '추가' }));

    const dialog = await screen.findByRole('dialog', {
      name: '설비·금형 추가 (SYN-PLANT-01 · 합성 공장)',
    });
    expect(
      requests.some((request) => ['/mdm/equipments', '/mdm/molds'].includes(request.url.pathname)),
    ).toBe(false);

    await pickMold(user, dialog, 'SYN-MOLD-03');
    await user.click(within(dialog).getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(resourceMapWrites(requests, 'POST')).toHaveLength(1);
    });

    const post = resourceMapWrites(requests, 'POST')[0]!;
    expect(JSON.parse(post.body)).toEqual({
      plantId: 9001,
      itemId: 1001,
      processId: null,
      equipmentId: null,
      moldId: 8503,
      isDefault: false,
      priorityNo: 100,
      remarks: null,
      moldChangeMinutes: null,
      purgeMinutes: null,
    });
    expect(post.headers.get('Idempotency-Key')).toMatch(UUID);
    expect(post.headers.has('If-Match')).toBe(false);

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('서버가 화면 범위 중복으로 거부하면 창 안 배너에 화면의 중복 문구가 난다', async () => {
    const duplicate: StubRoute = {
      match: (request) =>
        request.method === 'POST' && new URL(request.url).pathname === RESOURCE_MAPS_PATH,
      respond: () =>
        jsonResponse(
          {
            errors: [
              {
                scope: 'screen',
                code: 'UNIQUE_VIOLATION',
                message: '같은 품목·공정·설비·금형 매핑이 이미 있습니다.',
                uniqueScope: ['plantId', 'itemId', 'processId', 'equipmentId', 'moldId'],
              },
            ],
          },
          { status: 400 },
        ),
    };
    const { user } = renderScreen([duplicate, ...resourceMapRoutes([])], '?item=1001&tab=res');

    const pane = await findResourceMapPane();
    await within(pane).findByText('등록된 설비·금형이 없습니다');
    await user.click(within(pane).getByRole('button', { name: '추가' }));

    const dialog = await screen.findByRole('dialog', {
      name: '설비·금형 추가 (SYN-PLANT-01 · 합성 공장)',
    });
    await pickMold(user, dialog, 'SYN-MOLD-03');
    await user.click(within(dialog).getByRole('button', { name: '저장' }));

    expect(
      await within(dialog).findByText('공정, 설비, 금형이 같은 행이 이미 있습니다.'),
    ).toBeInTheDocument();
    expect(within(dialog).queryByText('같은 품목·공정·설비·금형 매핑이 이미 있습니다.')).toBeNull();
  });

  it('수정은 그 줄의 versionNo를 If-Match로 보낸다', async () => {
    const { requests, user } = renderScreen(resourceMapRoutes(), '?item=1001&tab=res');

    const pane = await findResourceMapPane();
    await user.click(
      await within(pane).findByRole('button', {
        name: 'SYN-PROC-01 · 합성 공정 가 / SYN-EQ-01 / SYN-MOLD-01 수정',
      }),
    );

    const dialog = await screen.findByRole('dialog', {
      name: '설비·금형 수정 (SYN-PLANT-01 · 합성 공장)',
    });
    await user.clear(within(dialog).getByLabelText('비고'));
    await user.click(within(dialog).getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(resourceMapWrites(requests, 'PUT')).toHaveLength(1);
    });

    const put = resourceMapWrites(requests, 'PUT')[0]!;
    expect(put.url.pathname).toBe('/mdm/item-resource-maps/6001');
    expect(put.headers.get('If-Match')).toBe('3');
    expect(JSON.parse(put.body)).toEqual({
      processId: 3001,
      equipmentId: 8001,
      moldId: 8501,
      isDefault: true,
      priorityNo: 10,
      remarks: null,
      moldChangeMinutes: 30,
      purgeMinutes: 15,
    });
  });

  it('자동 배정은 바꾸는 칸만 싣고 그 줄의 versionNo로 잠근다', async () => {
    const { requests, user } = renderScreen(resourceMapRoutes(), '?item=1001&tab=res');

    const pane = await findResourceMapPane();
    await user.click(
      await within(pane).findByRole('button', { name: '전체 공정 / SYN-MOLD-02 자동 배정 지정' }),
    );

    await waitFor(() => {
      expect(resourceMapWrites(requests, 'PUT')).toHaveLength(1);
    });

    const put = resourceMapWrites(requests, 'PUT')[0]!;
    expect(put.url.pathname).toBe('/mdm/item-resource-maps/6002');
    expect(put.headers.get('If-Match')).toBe('1');
    expect(JSON.parse(put.body)).toEqual({ isDefault: true });
  });

  it('다시 사용은 isActive만 바꾼다', async () => {
    const { requests, user } = renderScreen(resourceMapRoutes(), '?item=1001&tab=res');

    const pane = await findResourceMapPane();
    await user.click(
      await within(pane).findByRole('button', {
        name: 'SYN-PROC-01 · 합성 공정 가 / SYN-EQ-02 다시 사용',
      }),
    );

    await waitFor(() => {
      expect(resourceMapWrites(requests, 'PUT')).toHaveLength(1);
    });

    const put = resourceMapWrites(requests, 'PUT')[0]!;
    expect(put.headers.get('If-Match')).toBe('5');
    expect(JSON.parse(put.body)).toEqual({ isActive: true });
  });
});

describe('ItemExtendedAttrsScreen — 설비·금형 매핑의 판 갱신', () => {
  const [defaultRow, commonRow, inactiveRow] = itemResourceMapFixtures as [
    ItemResourceMapRow,
    ItemResourceMapRow,
    ItemResourceMapRow,
  ];

  const sequencedRoutes = (
    lists: ItemResourceMapRow[][],
    puts: (() => Response)[],
  ): StubRoute[] => {
    let listCall = 0;
    let putCall = 0;

    return [
      {
        match: (request) => isGet(request, RESOURCE_MAPS_PATH),
        respond: () => {
          const items = lists[Math.min(listCall, lists.length - 1)]!;
          listCall += 1;
          return jsonResponse({ items });
        },
      },
      {
        match: (request) =>
          request.method === 'PUT' &&
          new URL(request.url).pathname.startsWith(`${RESOURCE_MAPS_PATH}/`),
        respond: () => {
          const respond = puts[Math.min(putCall, puts.length - 1)]!;
          putCall += 1;
          return respond();
        },
      },
      ...resourceMapRoutes(),
    ];
  };

  const conflict = () => jsonResponse({ conflictCause: 'user', message: '충돌' }, { status: 409 });
  const saved = () => jsonResponse(defaultRow, { headers: { ETag: '9' } });

  const listGets = (requests: RecordedRequest[]) =>
    requests.filter(
      (request) => request.method === 'GET' && request.url.pathname === RESOURCE_MAPS_PATH,
    );

  const rowWithText = (pane: HTMLElement, text: string): HTMLElement => {
    const row = within(pane)
      .getAllByRole('row')
      .find((item) => within(item).queryByText(text) !== null);
    if (row === undefined) throw new Error(`${text} 줄이 없습니다`);
    return row;
  };

  it('자동 배정 뒤 목록을 다시 받고 앞의 ★ 표시가 사라진다', async () => {
    const afterSetDefault = [
      { ...commonRow, isDefault: true, versionNo: commonRow.versionNo + 1 },
      { ...defaultRow, isDefault: false, versionNo: defaultRow.versionNo + 1 },
      inactiveRow,
    ];
    const { requests, user } = renderScreen(
      sequencedRoutes([itemResourceMapFixtures, afterSetDefault], [saved]),
      '?item=1001&tab=res',
    );

    const pane = await findResourceMapPane();
    const setDefault = await within(pane).findByRole('button', {
      name: '전체 공정 / SYN-MOLD-02 자동 배정 지정',
    });
    const rowOrder = (): string[] =>
      within(pane)
        .getAllByRole('row')
        .slice(1)
        .map((row) =>
          within(row)
            .getAllByRole('cell')
            .slice(1, 4)
            .map((cell) => cell.textContent)
            .join(' | '),
        );
    const before = rowOrder();
    await user.click(setDefault);

    await waitFor(() => {
      expect(listGets(requests)).toHaveLength(2);
    });
    await waitFor(() => {
      expect(within(rowWithText(pane, 'SYN-EQ-01 · 합성 설비 A')).queryByText('★')).toBeNull();
    });
    expect(
      within(rowWithText(pane, 'SYN-MOLD-02 · 합성 금형 B')).getByText('★'),
    ).toBeInTheDocument();
    expect(rowOrder()).toEqual(before);
  });

  it('편집 창의 저장이 충돌하면 창에 안내가 나고, 최신 불러오기가 창을 닫고 목록을 다시 받는다', async () => {
    const { requests, user } = renderScreen(
      sequencedRoutes([itemResourceMapFixtures], [conflict]),
      '?item=1001&tab=res',
    );

    const pane = await findResourceMapPane();
    await user.click(
      await within(pane).findByRole('button', {
        name: 'SYN-PROC-01 · 합성 공정 가 / SYN-EQ-01 / SYN-MOLD-01 수정',
      }),
    );

    const dialog = await screen.findByRole('dialog', {
      name: '설비·금형 수정 (SYN-PLANT-01 · 합성 공장)',
    });
    await user.clear(within(dialog).getByLabelText('비고'));
    await user.click(within(dialog).getByRole('button', { name: '저장' }));

    expect(
      await within(dialog).findByText(
        '다른 사용자가 먼저 저장했습니다. 최신 내용을 불러온 뒤 다시 저장하세요.',
      ),
    ).toBeInTheDocument();
    expect(listGets(requests)).toHaveLength(1);

    await user.click(within(dialog).getByRole('button', { name: '최신 불러오기' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    await waitFor(() => {
      expect(listGets(requests)).toHaveLength(2);
    });
  });

  it('줄 작업이 충돌하면 표 위에 안내가 나고, 다시 받은 뒤 같은 버튼은 새 판으로 나간다', async () => {
    const refreshed = [
      defaultRow,
      { ...commonRow, versionNo: commonRow.versionNo + 4 },
      inactiveRow,
    ];
    const { requests, user } = renderScreen(
      sequencedRoutes([itemResourceMapFixtures, refreshed], [conflict, saved]),
      '?item=1001&tab=res',
    );

    const pane = await findResourceMapPane();
    const setDefaultName = '전체 공정 / SYN-MOLD-02 자동 배정 지정';
    await user.click(await within(pane).findByRole('button', { name: setDefaultName }));

    expect(
      await within(pane).findByText(
        '다른 사용자가 먼저 저장했습니다. 최신 내용을 불러온 뒤 다시 저장하세요.',
      ),
    ).toBeInTheDocument();
    expect(resourceMapWrites(requests, 'PUT')[0]?.headers.get('If-Match')).toBe(
      String(commonRow.versionNo),
    );

    await user.click(within(pane).getByRole('button', { name: '최신 불러오기' }));

    await waitFor(() => {
      expect(listGets(requests)).toHaveLength(2);
    });
    await waitFor(() => {
      expect(within(pane).getByRole('button', { name: setDefaultName })).toBeEnabled();
    });

    await user.click(within(pane).getByRole('button', { name: setDefaultName }));

    await waitFor(() => {
      expect(resourceMapWrites(requests, 'PUT')).toHaveLength(2);
    });
    expect(resourceMapWrites(requests, 'PUT')[1]?.headers.get('If-Match')).toBe(
      String(commonRow.versionNo + 4),
    );
  });
});

const RAW_ITEM: Item = {
  ...itemFixtures[0]!,
  itemTypeCode: 'RAW_MATERIAL',
  defaultPackageUomId: 7003,
  defaultPackageCount: 10,
};

const rawItemRoutes = (): StubRoute[] => [
  {
    match: (request) => isGet(request, `${ITEMS_PATH}/1001`),
    respond: () =>
      jsonResponse(
        {
          item: RAW_ITEM,
          editability: { codeEditable: false, reason: 'EDITABLE', referenceCount: 3 },
        },
        { headers: { ETag: 'W/"7"' } },
      ),
  },
  itemListRoute(),
  uomsRoute(),
];

describe('ItemExtendedAttrsScreen — 패키징 기본값 (US5)', () => {
  const NOT_DIVISIBLE =
    '패키징 수량이 올바르지 않습니다. 자재 LOT 기본크기를 정확히 나눌 수 있는 값을 입력해 주세요.';

  it('US5-1 LOT 당 패키징 수량을 고쳐 저장하면 두 칸이 숫자로 실린다', async () => {
    const { requests, user } = renderScreen([
      ...rawItemRoutes(),
      {
        match: (request) => isPut(request, `${ITEMS_PATH}/1001`),
        respond: () =>
          jsonResponse({ ...RAW_ITEM, defaultPackageCount: 50 }, { headers: { ETag: 'W/"8"' } }),
      },
    ]);

    await selectFirstItem(user);
    await findAttrsPane();
    const count = screen.getByLabelText('LOT 당 패키징 수량 기본값');
    await user.clear(count);
    await user.type(count, '50');
    await user.click(screen.getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(savedBodies(requests)).toHaveLength(1);
    });
    expect(savedBodies(requests)[0]).toMatchObject({
      defaultPackageUomId: 7003,
      defaultPackageCount: 50,
    });
  });

  it('US5-3 기본크기를 나누지 못하면(500 ÷ 30) 알림을 내고 보내지 않는다', async () => {
    const { requests, user } = renderScreen(rawItemRoutes());

    await selectFirstItem(user);
    await findAttrsPane();
    const count = screen.getByLabelText('LOT 당 패키징 수량 기본값');
    await user.clear(count);
    await user.type(count, '30');
    await user.click(screen.getByRole('button', { name: '저장' }));

    expect(await screen.findByText(NOT_DIVISIBLE)).toBeInTheDocument();
    expect(savedBodies(requests)).toHaveLength(0);
  });

  it('US5-2 하나만 비우면 보내지 않는다', async () => {
    const { requests, user } = renderScreen(rawItemRoutes());

    await selectFirstItem(user);
    await findAttrsPane();
    await user.clear(screen.getByLabelText('LOT 당 패키징 수량 기본값'));
    await user.click(screen.getByRole('button', { name: '저장' }));

    expect(
      await screen.findByText(
        '패키징 단위와 LOT 당 패키징 수량은 함께 입력하거나 함께 비워 주세요.',
      ),
    ).toBeInTheDocument();
    expect(savedBodies(requests)).toHaveLength(0);
  });

  it('US5-3 서버 400 INVALID 도 같은 문구로 그 칸 아래에 낸다', async () => {
    const { user } = renderScreen([
      ...rawItemRoutes(),
      itemSaveFailureRoute(400, {
        code: 'VALIDATION_ERROR',
        message: '검증 실패',
        errors: [
          { scope: 'field', field: 'defaultPackageCount', code: 'INVALID', message: 'server text' },
        ],
      }),
    ]);

    await selectFirstItem(user);
    await findAttrsPane();
    await editAndSave(user);

    expect(await screen.findByText(NOT_DIVISIBLE)).toBeInTheDocument();
  });
});
