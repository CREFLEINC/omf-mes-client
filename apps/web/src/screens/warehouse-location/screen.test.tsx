import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import type { QueryClient } from '@tanstack/react-query';
import userEvent from '@testing-library/user-event';
import { useNavigationType } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import { SessionProvider } from '../../patterns/session';
import { WAREHOUSE_LIST_KEY } from '../../patterns/warehouse-list';
import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubFetch,
  type StubRoute,
} from '../../test/api-harness';
import {
  businessUnitFixtures,
  locationFixtures,
  plantFixtures,
  uomFixtures,
  warehouseFixtures,
} from './fixtures';
import { WarehouseLocationScreen } from './screen';

const labelCanvas = vi.hoisted(() => ({ canDraw: true }));

vi.mock('../../patterns/label/tspl-preview', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../patterns/label/tspl-preview')>();

  return {
    ...actual,
    renderTsplPreview: (bytes: Uint8Array): string | null => {
      if (!labelCanvas.canDraw) return null;

      const lines = actual
        .parseTspl(bytes)
        .flatMap((command) =>
          command.kind === 'text' || command.kind === 'qr'
            ? [`${command.kind}:${command.content}`]
            : [],
        );

      return `data:image/png;label,${encodeURIComponent(lines.join('|'))}`;
    },
  };
});

const drawnLines = (src: string | null): string[] =>
  decodeURIComponent((src ?? '').replace('data:image/png;label,', '')).split('|');
import type { Location, Warehouse } from './types';

const ROUTE = '/master-data/warehouse-location';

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

const listBody = (items: unknown[], total = items.length): unknown => ({
  items,
  page: { page: 1, size: 20, total },
});

const warehouseListRoute = (items = warehouseFixtures, total = items.length): StubRoute => ({
  match: (request) => isGet(request, '/mdm/warehouses'),
  respond: () => jsonResponse(listBody(items, total)),
});

const lookupRoutes = (truncatedTotal?: number, plants = plantFixtures): StubRoute[] => [
  {
    match: (request) => isGet(request, '/mdm/plants'),
    respond: () => jsonResponse(listBody(plants, truncatedTotal ?? plants.length)),
  },
  {
    match: (request) => isGet(request, '/mdm/business-units'),
    respond: () => jsonResponse(listBody(businessUnitFixtures)),
  },
  {
    match: (request) => isGet(request, '/mdm/uoms'),
    respond: () => jsonResponse(listBody(uomFixtures)),
  },
  {
    match: (request) => isGet(request, '/mdm/code-values'),
    respond: (request) => {
      const group = new URL(request.url).searchParams.get('codeGroupCode');
      const values: Record<string, [string, string][]> = {
        WAREHOUSE_TYPE: [
          ['MATERIAL', '자재창고'],
          ['PRODUCT', '제품창고'],
          ['GENERAL', '일반창고'],
        ],
        LOCATION_TYPE: [
          ['RACK', '랙'],
          ['FLOOR', '바닥'],
        ],
        QUALITY_ZONE: [['NORMAL', '일반구역']],
        STORAGE_CONDITION: [['AMBIENT', '상온']],
        REISSUE_REASON: [['DAMAGED', '라벨 훼손']],
      };
      const items = (values[group ?? ''] ?? []).map(([code, codeName], index) => ({
        codeValueId: 5000 + index,
        codeGroupId: 500,
        code,
        codeName,
        displayOrder: index + 1,
        isActive: true,
      }));
      return jsonResponse(listBody(items));
    },
  },
];

const locationListRoute = (items = locationFixtures): StubRoute => ({
  match: (request) => isGet(request, '/mdm/locations'),
  respond: () => jsonResponse(listBody(items)),
});

const DEFAULT_EDITABILITY = { codeEditable: true, reason: 'EDITABLE' as const };

const warehouseDetailRoute = (
  warehouse: Warehouse = warehouseFixtures[0]!,
  editability: {
    codeEditable: boolean;
    reason: 'EDITABLE' | 'REFERENCED' | 'NOT_COUNTABLE' | 'RECEIVED_FROM_ERP';
    referenceCount?: number | null;
  } = DEFAULT_EDITABILITY,
  etag = '"7"',
): StubRoute => ({
  match: (request) => isGet(request, `/mdm/warehouses/${String(warehouse.warehouseId)}`),
  respond: () => jsonResponse({ warehouse, editability }, { headers: { ETag: etag } }),
});

const renderScreen = (
  routes: StubRoute[],
  search = '',
): {
  requests: RecordedRequest[];
  user: ReturnType<typeof userEvent.setup>;
  queryClient: QueryClient;
} => {
  const { fetch, requests } = createRecordingFetch(routes);
  const { queryClient } = renderWithProviders(
    <SessionProvider>
      <WarehouseLocationScreen />
    </SessionProvider>,
    { session: null, fetch, route: `${ROUTE}${search}` },
  );

  return { requests, user: userEvent.setup(), queryClient };
};

const listRequests = (requests: RecordedRequest[]): RecordedRequest[] =>
  requests.filter((request) => request.url.pathname === '/mdm/warehouses');

const openWarehouseEdit = async (
  user: ReturnType<typeof userEvent.setup>,
): Promise<HTMLElement> => {
  await user.click(await screen.findByRole('button', { name: '창고 정보' }));

  return screen.findByRole('dialog', { name: '창고 정보 수정' });
};

describe('WarehouseLocationScreen — 창고 목록 조회', () => {
  it('다시 시도를 누르면 목록 요청이 한 번 더 나간다', async () => {
    const { requests, user } = renderScreen([
      {
        match: (request) => isGet(request, '/mdm/warehouses'),
        respond: () => jsonResponse({ message: '' }, { status: 500 }),
      },
    ]);

    await user.click(await screen.findByRole('button', { name: '다시 시도' }));

    expect(listRequests(requests).length).toBeGreaterThan(1);
  });

  it('조건을 적용하면 요청 URL에 q·warehouseTypeCode·includeInactive가 실린다', async () => {
    const { requests, user } = renderScreen([warehouseListRoute(), ...lookupRoutes()]);
    await screen.findByRole('button', { name: 'WH-01' });

    await user.click(screen.getByRole('checkbox', { name: '미사용 포함' }));
    await user.type(screen.getByLabelText('창고 검색'), 'WH-0');
    await user.click(screen.getByRole('combobox', { name: '창고 유형' }));
    await user.click(screen.getByRole('option', { name: '자재창고' }));

    await waitFor(() => {
      const last = listRequests(requests).at(-1);
      expect(last?.url.searchParams.get('q')).toBe('WH-0');
      expect(last?.url.searchParams.get('warehouseTypeCode')).toBe('MATERIAL');
      expect(last?.url.searchParams.get('includeInactive')).toBe('true');
    });
  });

  it('창고 유형은 고르는 즉시 적용된다 — [조회] 없이 warehouseTypeCode 가 실린다', async () => {
    const { requests, user } = renderScreen([warehouseListRoute(), ...lookupRoutes()]);
    await screen.findByRole('button', { name: 'WH-01' });

    await user.click(screen.getByRole('combobox', { name: '창고 유형' }));
    await user.click(screen.getByRole('option', { name: '자재창고' }));

    await waitFor(() => {
      expect(listRequests(requests).at(-1)?.url.searchParams.get('warehouseTypeCode')).toBe(
        'MATERIAL',
      );
    });
  });

  it('유형을 고른 뒤 「미사용 포함」을 눌러도 고른 유형이 남는다', async () => {
    const { requests, user } = renderScreen([warehouseListRoute(), ...lookupRoutes()]);
    await screen.findByRole('button', { name: 'WH-01' });

    await user.click(screen.getByRole('combobox', { name: '창고 유형' }));
    await user.click(screen.getByRole('option', { name: '자재창고' }));
    await user.click(screen.getByRole('checkbox', { name: '미사용 포함' }));

    await waitFor(() => {
      const last = listRequests(requests).at(-1);
      expect(last?.url.searchParams.get('includeInactive')).toBe('true');
      expect(last?.url.searchParams.get('warehouseTypeCode')).toBe('MATERIAL');
    });
    expect(screen.getByRole('combobox', { name: '창고 유형' })).toHaveTextContent('자재창고');
  });

  it('검색어를 입력하던 중 유형·미사용 포함을 바꿔도 입력한 검색어가 남는다', async () => {
    const { requests, user } = renderScreen([warehouseListRoute(), ...lookupRoutes()]);
    await screen.findByRole('button', { name: 'WH-01' });

    await user.type(screen.getByLabelText('창고 검색'), 'WH-0');
    await user.click(screen.getByRole('combobox', { name: '창고 유형' }));
    await user.click(screen.getByRole('option', { name: '자재창고' }));
    await user.click(screen.getByRole('checkbox', { name: '미사용 포함' }));

    expect(screen.getByLabelText('창고 검색')).toHaveValue('WH-0');

    await waitFor(() => {
      const last = listRequests(requests).at(-1);
      expect(last?.url.searchParams.get('q')).toBe('WH-0');
      expect(last?.url.searchParams.get('warehouseTypeCode')).toBe('MATERIAL');
      expect(last?.url.searchParams.get('includeInactive')).toBe('true');
    });
  });

  it('조회 조건은 URL에 남는다 — 새로고침·공유가 같은 결과를 낸다', async () => {
    const { requests } = renderScreen([warehouseListRoute()], '?q=WH&type=MATERIAL&inactive=1');

    await screen.findByRole('button', { name: 'WH-01' });

    const first = listRequests(requests)[0];
    expect(first?.url.searchParams.get('q')).toBe('WH');
    expect(first?.url.searchParams.get('warehouseTypeCode')).toBe('MATERIAL');
    expect(first?.url.searchParams.get('includeInactive')).toBe('true');
  });

  it('공장은 고르는 즉시 적용된다 — [조회] 없이 plantId 가 실린다', async () => {
    const { requests, user } = renderScreen([warehouseListRoute(), ...lookupRoutes()]);
    await screen.findByRole('button', { name: 'WH-01' });
    expect(listRequests(requests)[0]?.url.searchParams.has('plantId')).toBe(false);

    await user.click(screen.getByRole('combobox', { name: '공장' }));
    await user.click(screen.getByRole('option', { name: '2공장' }));

    await waitFor(() => {
      expect(listRequests(requests).at(-1)?.url.searchParams.get('plantId')).toBe('12');
    });
    expect(screen.getByRole('combobox', { name: '공장' })).toHaveTextContent('2공장');
  });

  it('주소의 공장 조건이 첫 조회에 다른 조건과 함께 실린다', async () => {
    const { requests } = renderScreen(
      [warehouseListRoute(), ...lookupRoutes()],
      '?plant=12&type=MATERIAL&inactive=1',
    );
    await screen.findByRole('button', { name: 'WH-01' });

    const first = listRequests(requests)[0];
    expect(first?.url.searchParams.get('plantId')).toBe('12');
    expect(first?.url.searchParams.get('warehouseTypeCode')).toBe('MATERIAL');
    expect(first?.url.searchParams.get('includeInactive')).toBe('true');
  });

  it('주소의 공장이 정수가 아니면 plantId 를 싣지 않는다 — 서버가 400 으로 거절할 값을 보내지 않는다', async () => {
    const { requests } = renderScreen([warehouseListRoute(), ...lookupRoutes()], '?plant=abc');
    await screen.findByRole('button', { name: 'WH-01' });

    expect(
      listRequests(requests).every((request) => !request.url.searchParams.has('plantId')),
    ).toBe(true);
  });

  it('검색칸의 X 는 검색어만 비우고 공장 · 유형 조건은 그대로 다시 조회한다', async () => {
    const { requests, user } = renderScreen(
      [warehouseListRoute(), ...lookupRoutes()],
      '?q=WH&plant=12&type=MATERIAL',
    );
    await screen.findByRole('button', { name: 'WH-01' });

    expect(screen.queryByRole('button', { name: '초기화' })).toBeNull();
    await user.click(
      within(
        screen.getByRole('searchbox', { name: '창고 검색' }).closest('div')!.parentElement!,
      ).getByRole('button', { name: '지우기' }),
    );

    await waitFor(() => {
      const last = listRequests(requests).at(-1);
      expect(last?.url.searchParams.has('q')).toBe(false);
      expect(last?.url.searchParams.get('plantId')).toBe('12');
      expect(last?.url.searchParams.get('warehouseTypeCode')).toBe('MATERIAL');
    });
  });
});

describe('WarehouseLocationScreen — 창고 상세 조회', () => {
  it('창고를 고르면 상세 요청이 나가고 폼이 응답 값으로 채워진다', async () => {
    const { requests, user } = renderScreen([
      warehouseListRoute(),
      warehouseDetailRoute(warehouseFixtures[1]!),
      locationListRoute(),
      ...lookupRoutes(),
    ]);

    await user.click(await screen.findByRole('button', { name: 'WH-02' }));

    expect(await screen.findByLabelText('창고명')).toHaveValue('1공장 제품창고');
    expect(screen.getByLabelText('창고 코드')).toHaveValue('WH-02');
    expect(requests.some((request) => request.url.pathname === '/mdm/warehouses/1002')).toBe(true);
  });

  it('고르기 전에는 상세 요청이 나가지 않는다', async () => {
    const { requests } = renderScreen([warehouseListRoute(), ...lookupRoutes()]);
    await screen.findByRole('button', { name: 'WH-01' });

    expect(requests.some((request) => /^\/mdm\/warehouses\/\d+$/.test(request.url.pathname))).toBe(
      false,
    );
  });

  it('창고 정보에 거래처 칸이 없고 거래처 목록을 부르지 않는다', async () => {
    const { requests } = renderScreen(
      [warehouseListRoute(), warehouseDetailRoute(), locationListRoute(), ...lookupRoutes()],
      '?wh=1001',
    );

    await screen.findByLabelText('창고명');

    expect(screen.queryByRole('combobox', { name: '거래처' })).not.toBeInTheDocument();
    expect(requests.some((request) => request.url.pathname === '/mdm/partners')).toBe(false);
  });
});

const aliasInput = async (
  user: ReturnType<typeof userEvent.setup>,
  dialog: HTMLElement,
): Promise<HTMLElement> => {
  const pen = within(dialog).queryByRole('button', { name: '별칭 수정' });
  if (pen !== null) await user.click(pen);
  return within(dialog).getByRole('textbox', { name: '별칭' });
};

const openLocationTab = async (
  _user?: ReturnType<typeof userEvent.setup>,
): Promise<HTMLElement> => {
  await screen.findByRole('button', { name: '창고 정보' });

  return screen.getByRole('region', { name: 'Location' });
};

describe('WarehouseLocationScreen — Location 계층 조회', () => {
  it('창고를 고르면 warehouseId가 실린 Location 요청이 나간다', async () => {
    const { requests } = renderScreen(
      [warehouseListRoute(), warehouseDetailRoute(), locationListRoute(), ...lookupRoutes()],
      '?wh=1001',
    );

    await screen.findByLabelText('창고명');

    const request = requests.find((candidate) => candidate.url.pathname === '/mdm/locations');
    expect(request?.url.searchParams.get('warehouseId')).toBe('1001');
  });

  it('창고를 고르기 전에는 Location 요청이 나가지 않는다', async () => {
    const { requests } = renderScreen([warehouseListRoute(), ...lookupRoutes()]);
    await screen.findByRole('button', { name: 'WH-01' });

    expect(requests.some((request) => request.url.pathname === '/mdm/locations')).toBe(false);
  });

  it('Location이 한 쪽을 넘으면 모든 쪽을 모아 마지막 항목까지 표시한다', async () => {
    const items: Location[] = Array.from({ length: 3 }, (_, index) => ({
      ...locationFixtures[0]!,
      locationId: 3000 + index,
      locationCode: `L-${String(index + 1).padStart(3, '0')}`,
      locationName: `Location ${String(index + 1)}`,
    }));
    const STUB_PAGE_SIZE = 2;
    const { requests, user } = renderScreen(
      [
        warehouseListRoute(),
        warehouseDetailRoute(),
        {
          match: (request) => isGet(request, '/mdm/locations'),
          respond: (request) => {
            const pageNumber = Number(new URL(request.url).searchParams.get('page'));
            const from = (pageNumber - 1) * STUB_PAGE_SIZE;

            return jsonResponse({
              items: items.slice(from, from + STUB_PAGE_SIZE),
              page: { page: pageNumber, size: STUB_PAGE_SIZE, total: items.length },
            });
          },
        },
        ...lookupRoutes(),
      ],
      '?wh=1001',
    );

    const panel = await openLocationTab(user);

    expect(await within(panel).findByRole('button', { name: 'L-003' })).toBeInTheDocument();

    const locationRequests = requests.filter(
      (request) => request.url.pathname === '/mdm/locations',
    );

    expect(locationRequests.map((request) => request.url.searchParams.get('page'))).toEqual([
      '1',
      '2',
    ]);

    expect(locationRequests.map((request) => request.url.searchParams.get('size'))).toEqual([
      '200',
      '200',
    ]);
  });
});

const editWarehouse = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
  const dialog =
    screen.queryByRole('dialog', { name: '창고 정보 수정' }) ?? (await openWarehouseEdit(user));
  await user.click(within(dialog).getByRole('switch', { name: '불량 창고' }));
  const confirm = screen.getByRole('dialog', { name: '불량 창고로 지정할까요?' });
  await user.click(within(confirm).getByRole('button', { name: '확인' }));
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const writeRequests = (requests: RecordedRequest[], method: string): RecordedRequest[] =>
  requests.filter((request) => request.method === method);

const saveRoutes = (put: StubRoute): StubRoute[] => [
  warehouseListRoute(),
  warehouseDetailRoute(),
  locationListRoute(),
  ...lookupRoutes(),
  put,
];

const putRoute = (respond: StubRoute['respond']): StubRoute => ({
  match: (request) =>
    request.method === 'PUT' && new URL(request.url).pathname === '/mdm/warehouses/1001',
  respond,
});

describe('WarehouseLocationScreen — 적치 규칙 탭 없음', () => {
  it('옛 tab=putaway 로 열어도 같은 화면이고 적치 규칙은 없다', async () => {
    const { requests } = renderScreen(
      [
        warehouseListRoute(),
        warehouseDetailRoute(warehouseFixtures[0]!),
        locationListRoute(),
        ...lookupRoutes(),
      ],
      '?wh=1001&tab=putaway',
    );

    await openLocationTab();
    expect(screen.queryByRole('tab')).toBeNull();
    expect(screen.queryByText('적치 규칙')).toBeNull();
    expect(requests.some((request) => request.url.pathname.startsWith('/logistics/'))).toBe(false);
  });
});

describe('WarehouseLocationScreen — 창고 수정 저장', () => {
  it('저장하면 PUT에 UUID 멱등 키와 상세 경로의 If-Match가 실린다', async () => {
    const { requests, user } = renderScreen(
      saveRoutes(
        putRoute(() =>
          jsonResponse(
            { ...warehouseFixtures[0]!, isDefect: true },
            {
              headers: { ETag: '"8"' },
            },
          ),
        ),
      ),
      '?wh=1001',
    );

    await editWarehouse(user);
    await user.click(screen.getByRole('button', { name: '저장' }));

    expect(await screen.findByText('저장했습니다')).toBeInTheDocument();

    const put = writeRequests(requests, 'PUT')[0];
    expect(put?.headers.get('Idempotency-Key')).toMatch(UUID_PATTERN);
    expect(put?.headers.get('If-Match')).toBe('"7"');
    expect(JSON.parse(put?.body ?? '{}')).toMatchObject({
      warehouseName: '1공장 자재창고',
      isExternal: false,
      isDefect: true,
      businessUnitId: 21,
    });
  });

  it('저장하면 다른 화면이 받아 둔 창고 목록을 낡은 것으로 돌려 다음에 다시 받게 한다', async () => {
    const { user, queryClient } = renderScreen(
      saveRoutes(putRoute(() => jsonResponse(warehouseFixtures[0]!, { headers: { ETag: '"8"' } }))),
      '?wh=1001',
    );
    const listOfOtherScreen = [...WAREHOUSE_LIST_KEY, { includeInactive: true }];
    queryClient.setQueryData(listOfOtherScreen, {
      items: [],
      page: { page: 1, size: 200, total: 0 },
      truncated: false,
    });

    await editWarehouse(user);
    await user.click(screen.getByRole('button', { name: '저장' }));

    expect(await screen.findByText('저장했습니다')).toBeInTheDocument();
    expect(queryClient.getQueryState(listOfOtherScreen)?.isInvalidated).toBe(true);
  });
});

describe('WarehouseLocationScreen — 창고 등록 없음', () => {
  it('옛 mode=create 주소는 등록 판 없이 창고를 고르라고 안내한다', async () => {
    const { requests } = renderScreen([warehouseListRoute(), ...lookupRoutes()], '?mode=create');

    expect(await screen.findByText('창고를 먼저 선택해 주세요')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: '창고 추가' })).toBeNull();
    expect(screen.queryByLabelText('창고 코드')).toBeNull();
    expect(requests.some((request) => request.method === 'POST')).toBe(false);
  });
});

const DEACTIVATE_PATH = '/mdm/warehouses/1001:deactivate';

const STOCK_PATH = '/inventory/balances';

const stockRoute = (
  summary: { itemCount: number; lotCount: number; onHandQty: number } = {
    itemCount: 0,
    lotCount: 0,
    onHandQty: 0,
  },
): StubRoute => ({
  match: (request) => isGet(request, STOCK_PATH),
  respond: () =>
    jsonResponse({
      items: [],
      page: { page: 1, size: 20, total: 0 },
      summary: { ...summary, availableQty: summary.onHandQty, blockedQty: 0, asOf: null },
    }),
});

const deactivateRoutes = (deactivate: StubRoute, stock: StubRoute = stockRoute()): StubRoute[] => [
  warehouseListRoute(),
  warehouseDetailRoute(),
  locationListRoute(),
  ...lookupRoutes(),
  stock,
  deactivate,
];

const deactivateRoute = (respond: StubRoute['respond']): StubRoute => ({
  match: (request) =>
    request.method === 'POST' && new URL(request.url).pathname === DEACTIVATE_PATH,
  respond,
});

const openDeactivateDialog = async (
  user: ReturnType<typeof userEvent.setup>,
): Promise<HTMLElement> => {
  const edit = await openWarehouseEdit(user);
  await user.click(within(edit).getByRole('button', { name: '사용 중지' }));

  const dialog = screen.getByRole('dialog', { name: '창고 사용 중지' });
  await waitFor(() =>
    expect(within(dialog).getByRole('button', { name: '사용 중지' })).not.toBeDisabled(),
  );
  return dialog;
};

describe('WarehouseLocationScreen — 창고 사용 중지', () => {
  it('사용 중지를 눌러도 확인 전에는 요청이 나가지 않는다', async () => {
    const { requests, user } = renderScreen(
      deactivateRoutes(deactivateRoute(() => jsonResponse(warehouseFixtures[0]!))),
      '?wh=1001',
    );

    const dialog = await openDeactivateDialog(user);

    expect(within(dialog).getByText('창고 사용 중지')).toBeInTheDocument();
    expect(requests.some((request) => request.url.pathname === DEACTIVATE_PATH)).toBe(false);
  });

  it('남은 재고가 있으면 품목 수 · LOT 수를 보이고, 막지 않는다', async () => {
    const { requests, user } = renderScreen(
      deactivateRoutes(
        deactivateRoute(() => jsonResponse({ ...warehouseFixtures[0]!, isActive: false })),
        stockRoute({ itemCount: 3, lotCount: 12, onHandQty: 480 }),
      ),
      '?wh=1001',
    );

    const dialog = await openDeactivateDialog(user);

    expect(within(dialog).getByText('잔여 재고: 품목 3, LOT 12')).toBeInTheDocument();
    expect(within(dialog).queryByText(/480/)).not.toBeInTheDocument();
    const stock = requests.find((request) => request.url.pathname === STOCK_PATH);
    expect(stock?.url.searchParams.get('warehouseId')).toBe('1001');
    expect(stock?.url.searchParams.get('size')).toBe('1');

    await user.click(within(dialog).getByRole('button', { name: '사용 중지' }));
    expect(await screen.findByText('저장했습니다')).toBeInTheDocument();
  });

  it('확인하면 :deactivate로 POST가 나가고 If-Match가 상세 경로의 토큰이다', async () => {
    const { requests, user } = renderScreen(
      deactivateRoutes(
        deactivateRoute(() => jsonResponse({ ...warehouseFixtures[0]!, isActive: false })),
      ),
      '?wh=1001',
    );

    const dialog = await openDeactivateDialog(user);
    await user.click(within(dialog).getByRole('button', { name: '사용 중지' }));

    expect(await screen.findByText('저장했습니다')).toBeInTheDocument();

    const request = requests.find((candidate) => candidate.url.pathname === DEACTIVATE_PATH);
    expect(request?.method).toBe('POST');
    expect(request?.headers.get('Idempotency-Key')).toMatch(UUID_PATTERN);
    expect(request?.headers.get('If-Match')).toBe('"7"');
  });
});

const locationDetailRoute = (
  location = locationFixtures[1]!,
  editability: {
    codeEditable: boolean;
    reason: 'EDITABLE' | 'REFERENCED' | 'NOT_COUNTABLE' | 'RECEIVED_FROM_ERP';
    referenceCount?: number | null;
  } = DEFAULT_EDITABILITY,
  etag = '"5"',
): StubRoute => ({
  match: (request) => isGet(request, `/mdm/locations/${String(location.locationId)}`),
  respond: () => jsonResponse({ location, editability }, { headers: { ETag: etag } }),
});

const isLabelList = (request: Request): boolean => isGet(request, '/app/document-issues');

const labelIssue = (documentIssueLogId: number, issueSeq: number, targetId = 2001): unknown => ({
  documentIssueLogId,
  documentTypeCode: 'LOCATION_LABEL',
  target: { targetTypeCode: 'LOCATION', targetId, displayName: 'A-01' },
  issueSeq,
  issuedBy: 1,
  issuedByName: '테스트 사용자',
  issuedAt: '2026-09-09T00:00:00Z',
  printOutcome: 'PENDING',
});

const noLabelRoute: StubRoute = {
  match: isLabelList,
  respond: () => jsonResponse(listBody([])),
};

const isItemsList = (request: Request): boolean =>
  request.method === 'GET' && /^\/mdm\/locations\/\d+\/items$/.test(new URL(request.url).pathname);

const noItemsRoute: StubRoute = {
  match: isItemsList,
  respond: () => jsonResponse({ items: [] }),
};

const locationWriteRoutes = (...extra: StubRoute[]): StubRoute[] => [
  warehouseListRoute(),
  warehouseDetailRoute(),
  locationListRoute(),
  ...lookupRoutes(),
  ...extra,
  noLabelRoute,
  noItemsRoute,
];

describe('WarehouseLocationScreen — Location 등록·수정', () => {
  it('랙을 누르면 랙 창이 열려 지금 층 · 셀 수로 시작하고, 늘린 층 · 셀만 만든다', async () => {
    const { requests, user } = renderScreen(
      locationWriteRoutes(locationDetailRoute(), {
        match: (request) =>
          request.method === 'POST' && new URL(request.url).pathname === '/mdm/locations',
        respond: () => jsonResponse({ ...locationFixtures[2]!, locationId: 2010 }, { status: 201 }),
      }),
      '?wh=1001',
    );

    const panel = await openLocationTab(user);
    await user.click(within(panel).getByRole('button', { name: 'A-01-01' }));
    const dialog = screen.getByRole('dialog', { name: '랙 수정' });
    expect(within(dialog).queryByRole('combobox', { name: '상위 위치' })).toBeNull();
    expect(within(dialog).getByLabelText('행 (층 수)')).toHaveValue('1');
    expect(within(dialog).getByLabelText('열 (층마다 셀 수)')).toHaveValue('0');
    await user.clear(within(dialog).getByLabelText('행 (층 수)'));
    await user.type(within(dialog).getByLabelText('행 (층 수)'), '0');
    expect(within(dialog).queryByText(/숫자로 입력해 주세요/u)).not.toBeInTheDocument();
    expect(within(dialog).getByLabelText('열 (층마다 셀 수)')).toBeDisabled();
    await user.clear(within(dialog).getByLabelText('행 (층 수)'));
    await user.type(within(dialog).getByLabelText('행 (층 수)'), '2');
    await waitFor(() => expect(within(dialog).getByRole('button', { name: '저장' })).toBeEnabled());
    await user.click(within(dialog).getByRole('button', { name: '저장' }));

    expect(await screen.findByText('저장했습니다')).toBeInTheDocument();
    const posts = requests.filter(
      (request) => request.method === 'POST' && request.url.pathname === '/mdm/locations',
    );
    expect(posts.map((post) => JSON.parse(post.body ?? '{}').locationLevelCode)).toEqual(['LEVEL']);
    expect(JSON.parse(posts[0]?.body ?? '{}')).toMatchObject({ parentLocationId: 2002 });
    expect(requests.some((request) => request.method === 'PUT')).toBe(false);
  });

  it('수정 창의 삭제는 확인 뒤 DELETE 를 보내고, 서버가 거절하면 사유를 보인다', async () => {
    let refuse = true;
    const { requests, user } = renderScreen(
      locationWriteRoutes(locationDetailRoute(locationFixtures[0]!), {
        match: (request) =>
          request.method === 'DELETE' && new URL(request.url).pathname === '/mdm/locations/2001',
        respond: () =>
          refuse
            ? jsonResponse(
                {
                  errors: [
                    {
                      scope: 'screen',
                      code: 'STATE_LOCKED',
                      message: '쓰인 위치라 지울 수 없습니다.',
                    },
                  ],
                },
                { status: 400 },
              )
            : new Response(null, { status: 204 }),
      }),
      '?wh=1001',
    );

    const panel = await openLocationTab(user);
    await user.click(within(panel).getByRole('button', { name: 'A-01' }));
    const form = screen.getByRole('dialog', { name: 'Location 수정' });
    await waitFor(() => expect(within(form).getByRole('button', { name: '삭제' })).toBeEnabled());
    await user.click(within(form).getByRole('button', { name: '삭제' }));

    const confirm = screen.getByRole('dialog', { name: '위치 삭제' });
    expect(within(confirm).getByText('A-01')).toBeInTheDocument();
    expect(within(confirm).getByText('위치 3개가 함께 삭제됩니다.')).toBeInTheDocument();
    await user.click(within(confirm).getByRole('button', { name: '삭제' }));
    expect(await within(confirm).findByText('쓰인 위치라 지울 수 없습니다.')).toBeInTheDocument();

    refuse = false;
    await user.click(within(confirm).getByRole('button', { name: '삭제' }));
    expect(await screen.findByText('삭제했습니다')).toBeInTheDocument();
    const deletes = requests.filter((request) => request.method === 'DELETE');
    expect(deletes).toHaveLength(2);
    expect(deletes[1]?.headers.get('Idempotency-Key')).toMatch(UUID_PATTERN);
  });

  it('행 0 이면 열이 0 으로 잠기고 랙만 만든다(:rack 0 · 0)', async () => {
    const created = {
      ...locationFixtures[1]!,
      locationId: 2009,
      locationCode: 'A-01-R001',
      locationName: 'A-01-R001',
      aliasName: null,
    };
    const { requests, user } = renderScreen(
      locationWriteRoutes(
        {
          match: (request) =>
            request.method === 'POST' && new URL(request.url).pathname === '/mdm/locations:rack',
          respond: () => jsonResponse(created, { status: 201 }),
        },
        locationDetailRoute(created, DEFAULT_EDITABILITY, '"7"'),
      ),
      '?wh=1001',
    );

    const panel = await openLocationTab(user);
    await user.click(within(panel).getAllByRole('checkbox')[1]!);
    await user.click(within(panel).getByRole('button', { name: '랙 추가' }));

    const dialog = screen.getByRole('dialog');
    await user.clear(within(dialog).getByLabelText('행 (층 수)'));
    await user.type(within(dialog).getByLabelText('행 (층 수)'), '0');
    expect(within(dialog).getByLabelText('열 (층마다 셀 수)')).toBeDisabled();
    expect(within(dialog).getByLabelText('열 (층마다 셀 수)')).toHaveValue('0');
    await user.click(within(dialog).getByRole('button', { name: '저장' }));

    expect(await screen.findByText('등록했습니다')).toBeInTheDocument();
    const rackPost = requests.find((request) => request.url.pathname === '/mdm/locations:rack');
    expect(JSON.parse(rackPost?.body ?? '{}')).toEqual({
      parentLocationId: 2001,
      levelCount: 0,
      cellCountPerLevel: 0,
    });
  });

  it('랙 추가는 랙 · 층 · 셀을 한 번에 만들고(:rack) 별칭은 만든 뒤 붙인다', async () => {
    const created = {
      ...locationFixtures[1]!,
      locationId: 2009,
      locationCode: 'A-01-R001',
      locationName: 'A-01-R001',
      aliasName: null,
    };
    const { requests, user } = renderScreen(
      locationWriteRoutes(
        {
          match: (request) =>
            request.method === 'POST' && new URL(request.url).pathname === '/mdm/locations:rack',
          respond: () => jsonResponse(created, { status: 201 }),
        },
        locationDetailRoute(created, DEFAULT_EDITABILITY, '"7"'),
        {
          match: (request) =>
            request.method === 'PUT' && new URL(request.url).pathname === '/mdm/locations/2009',
          respond: () => jsonResponse({ ...created, aliasName: '원자재 랙' }),
        },
      ),
      '?wh=1001',
    );

    const panel = await openLocationTab(user);
    await user.click(within(panel).getAllByRole('checkbox')[1]!);
    await user.click(within(panel).getByRole('button', { name: '랙 추가' }));

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByLabelText('상위 위치')).toHaveTextContent(/^A-01$/);
    expect(within(dialog).getByLabelText('위치 코드')).toHaveTextContent('A-01-R001');
    await user.type(await aliasInput(user, dialog), '원자재 랙');
    await user.clear(within(dialog).getByLabelText('행 (층 수)'));
    await user.type(within(dialog).getByLabelText('행 (층 수)'), '2');
    await user.clear(within(dialog).getByLabelText('열 (층마다 셀 수)'));
    await user.type(within(dialog).getByLabelText('열 (층마다 셀 수)'), '3');
    const table = within(dialog).getByRole('table', { name: '층 및 셀 배치' });
    expect(
      within(table)
        .getAllByRole('rowheader')
        .map((cell) => cell.textContent),
    ).toEqual(['2층', '1층']);
    expect(within(table).getAllByRole('columnheader')).toHaveLength(4);
    await user.click(within(dialog).getByRole('button', { name: '저장' }));

    expect(await screen.findByText('등록했습니다')).toBeInTheDocument();

    const rackPost = requests.find((request) => request.url.pathname === '/mdm/locations:rack');
    expect(rackPost?.headers.get('Idempotency-Key')).toMatch(UUID_PATTERN);
    expect(JSON.parse(rackPost?.body ?? '{}')).toEqual({
      parentLocationId: 2001,
      levelCount: 2,
      cellCountPerLevel: 3,
    });
    expect(
      requests.some(
        (request) => request.method === 'POST' && request.url.pathname === '/mdm/locations',
      ),
    ).toBe(false);
    const put = requests.find(
      (request) => request.method === 'PUT' && request.url.pathname === '/mdm/locations/2009',
    );
    expect(put?.headers.get('If-Match')).toBe('"7"');
    expect(JSON.parse(put?.body ?? '{}')).toMatchObject({ aliasName: '원자재 랙' });
  });

  it('검증이 걸리면 요청을 보내지 않고 인라인 오류를 낸다', async () => {
    const { requests, user } = renderScreen(
      locationWriteRoutes(locationDetailRoute(locationFixtures[0]!)),
      '?wh=1001',
    );

    const panel = await openLocationTab(user);
    await user.click(within(panel).getByRole('button', { name: 'A-01' }));

    const dialog = screen.getByRole('dialog');
    const alias = await aliasInput(user, dialog);
    await user.clear(alias);
    await user.paste('가'.repeat(201));
    await waitFor(() => expect(within(dialog).getByRole('button', { name: '저장' })).toBeEnabled());
    await user.click(within(dialog).getByRole('button', { name: '저장' }));

    expect(within(dialog).getByText('별칭은 200자 이하로 입력해 주세요.')).toBeInTheDocument();
    expect(requests.some((request) => request.method === 'PUT')).toBe(false);
  });

  it('편집 다이얼로그를 열면 상세를 조회하고 위치 코드는 글자로 보인다', async () => {
    const { requests, user } = renderScreen(
      locationWriteRoutes(locationDetailRoute(locationFixtures[1]!)),
      '?wh=1001',
    );

    const panel = await openLocationTab(user);
    await user.click(within(panel).getByRole('button', { name: 'A-01-01' }));

    const dialog = screen.getByRole('dialog');
    await waitFor(() =>
      expect(requests.some((request) => request.url.pathname === '/mdm/locations/2002')).toBe(true),
    );
    expect(within(dialog).getByRole('button', { name: '저장' })).toBeDisabled();
    expect(within(dialog).getByLabelText('위치 코드')).toHaveTextContent('A-01-01');
    expect(within(dialog).queryByRole('textbox', { name: '위치 코드' })).not.toBeInTheDocument();
    expect(within(dialog).queryByText('MES가 자동으로 발행합니다.')).not.toBeInTheDocument();
    expect(requests.some((request) => request.url.pathname === '/mdm/locations/2002')).toBe(true);
  });

  it('편집 폼과 If-Match를 같은 최신 상세 응답에서 가져온다', async () => {
    const latest = { ...locationFixtures[0]!, aliasName: '서버 최신 별칭' };
    const { requests, user } = renderScreen(
      locationWriteRoutes(locationDetailRoute(latest), {
        match: (request) =>
          request.method === 'PUT' && new URL(request.url).pathname === '/mdm/locations/2001',
        respond: () => jsonResponse({ ...latest, aliasName: '서버 최신 별칭 수정' }),
      }),
      '?wh=1001',
    );

    const panel = await openLocationTab(user);
    await user.click(within(panel).getByRole('button', { name: 'A-01' }));

    const dialog = screen.getByRole('dialog');
    await waitFor(() =>
      expect(within(dialog).getByLabelText('별칭')).toHaveTextContent('서버 최신 별칭'),
    );
    await user.type(await aliasInput(user, dialog), ' 수정');
    await user.click(within(dialog).getByRole('button', { name: '저장' }));

    expect(await screen.findByText('저장했습니다')).toBeInTheDocument();

    const put = requests.find(
      (request) => request.method === 'PUT' && request.url.pathname === '/mdm/locations/2001',
    );
    expect(put?.headers.get('If-Match')).toBe('"5"');
    expect(put?.headers.get('Idempotency-Key')).toMatch(UUID_PATTERN);
    expect(JSON.parse(put?.body ?? '{}')).toMatchObject({
      aliasName: '서버 최신 별칭 수정',
      locationName: '서버 최신 별칭 수정',
    });
    for (const key of ['parentLocationId', 'locationCode', 'warehouseId']) {
      expect(JSON.parse(put?.body ?? '{}')).not.toHaveProperty(key);
    }
  });

  it('상세와 잠금 토큰을 확보하지 못하면 쓰기를 잠그고 재시도를 안내한다', async () => {
    const { requests, user } = renderScreen(
      locationWriteRoutes({
        match: (request) => isGet(request, '/mdm/locations/2001'),
        respond: () => jsonResponse({ message: '' }, { status: 500 }),
      }),
      '?wh=1001',
    );

    const panel = await openLocationTab(user);
    await user.click(within(panel).getByRole('button', { name: 'A-01' }));

    const dialog = screen.getByRole('dialog');

    expect(await within(dialog).findByText(messages.httpError.loadTitle)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: '별칭 수정' })).toBeDisabled();
    expect(within(dialog).getByRole('button', { name: '저장' })).toBeDisabled();
    expect(within(dialog).getByRole('button', { name: '사용 중지' })).toBeDisabled();
    expect(requests.some((request) => request.method === 'PUT')).toBe(false);
  });

  it('Location 검색어를 서버 q로 보내고 미사용 항목도 함께 조회한다', async () => {
    const { requests, user } = renderScreen(locationWriteRoutes(), '?wh=1001');
    const panel = await openLocationTab(user);

    await user.type(within(panel).getByRole('searchbox', { name: 'Location 검색' }), 'B-01');
    expect(within(panel).queryByText('Location 검색')).not.toBeInTheDocument();

    await waitFor(() => {
      const last = requests.filter((request) => request.url.pathname === '/mdm/locations').at(-1);
      expect(last?.url.searchParams.get('q')).toBe('B-01');
      expect(last?.url.searchParams.get('includeInactive')).toBe('true');
    });
  });

  it('Location 사용 중지는 상세 ETag를 보내고 확인 뒤 실행한다', async () => {
    const { requests, user } = renderScreen(
      locationWriteRoutes(locationDetailRoute(locationFixtures[0]!), {
        match: (request) =>
          request.method === 'POST' &&
          new URL(request.url).pathname === '/mdm/locations/2001:deactivate',
        respond: () => jsonResponse({ ...locationFixtures[0]!, isActive: false }),
      }),
      '?wh=1001',
    );

    const panel = await openLocationTab(user);
    await user.click(within(panel).getByRole('button', { name: 'A-01' }));
    const editDialog = screen.getByRole('dialog');
    await within(editDialog).findByLabelText('위치 코드');
    await user.click(within(editDialog).getByRole('button', { name: '사용 중지' }));
    const confirmDialog = screen.getByRole('dialog', { name: '위치 사용 중지' });
    await user.click(within(confirmDialog).getByRole('button', { name: '사용 중지' }));

    await waitFor(() =>
      expect(
        requests.some(
          (request) =>
            request.url.pathname === '/mdm/locations/2001:deactivate' &&
            request.headers.get('If-Match') === '"5"',
        ),
      ).toBe(true),
    );
  });

  it('Location 을 사용 중지하면 나눈 창고만 받아 둔 목록도 다음에 다시 받게 한다', async () => {
    const { user, queryClient } = renderScreen(
      locationWriteRoutes(locationDetailRoute(locationFixtures[0]!), {
        match: (request) =>
          request.method === 'POST' &&
          new URL(request.url).pathname === '/mdm/locations/2001:deactivate',
        respond: () => jsonResponse({ ...locationFixtures[0]!, isActive: false }),
      }),
      '?wh=1001',
    );
    const dividedWarehouses = [...WAREHOUSE_LIST_KEY, { dividedOnly: true }];
    queryClient.setQueryData(dividedWarehouses, {
      items: [],
      page: { page: 1, size: 200, total: 0 },
      truncated: false,
    });

    const panel = await openLocationTab(user);
    await user.click(within(panel).getByRole('button', { name: 'A-01' }));
    const editDialog = screen.getByRole('dialog');
    await within(editDialog).findByLabelText('위치 코드');
    await user.click(within(editDialog).getByRole('button', { name: '사용 중지' }));
    const confirmDialog = screen.getByRole('dialog', { name: '위치 사용 중지' });
    await user.click(within(confirmDialog).getByRole('button', { name: '사용 중지' }));

    await waitFor(() => {
      expect(queryClient.getQueryState(dividedWarehouses)?.isInvalidated).toBe(true);
    });
  });

  it('위치를 누르면 창 안에 마지막 회차의 라벨 그림과 내려받기 · 재발행이 보인다', async () => {
    const { requests, user } = renderScreen(
      locationWriteRoutes(locationDetailRoute(locationFixtures[3]!), {
        match: isLabelList,
        respond: () =>
          jsonResponse(listBody([labelIssue(7001, 1, 2004), labelIssue(7002, 2, 2004)])),
      }),
      '?wh=1001',
    );

    const panel = await openLocationTab(user);
    await user.click(within(panel).getByRole('button', { name: 'B-01' }));
    const dialog = screen.getByRole('dialog');

    const image = await within(dialog).findByRole('img', { name: 'B-01 라벨 2차' });
    expect(drawnLines(image.getAttribute('src'))).toEqual([
      'text:LOCATION',
      'text:#2',
      'text:B-01',
      'text:WH WH-01',
      'qr:B-01',
    ]);
    expect(within(dialog).getByRole('link', { name: '이미지 다운로드' })).toHaveAttribute(
      'download',
      'B-01.png',
    );
    expect(within(dialog).getByRole('button', { name: '재인쇄' })).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: '라벨 발행' })).not.toBeInTheDocument();

    const list = requests.find((request) => request.url.pathname === '/app/document-issues');
    expect(Object.fromEntries(list?.url.searchParams ?? [])).toMatchObject({
      documentTypeCode: 'LOCATION_LABEL',
      targetTypeCode: 'LOCATION',
      targetId: '2004',
    });
  });

  it('발행한 적이 없으면 라벨 발행 단추만 있고, 누르면 사유 없이 발행해 그림을 보인다', async () => {
    let issued: unknown[] = [];
    const { requests, user } = renderScreen(
      locationWriteRoutes(
        locationDetailRoute(locationFixtures[3]!),
        { match: isLabelList, respond: () => jsonResponse(listBody(issued)) },
        {
          match: (request) =>
            request.method === 'POST' && new URL(request.url).pathname === '/app/document-issues',
          respond: () => {
            issued = [labelIssue(7001, 1, 2004)];
            return jsonResponse({ items: issued, issuedCount: 1 }, { status: 201 });
          },
        },
      ),
      '?wh=1001',
    );

    const panel = await openLocationTab(user);
    await user.click(within(panel).getByRole('button', { name: 'B-01' }));
    const dialog = screen.getByRole('dialog');

    await user.click(await within(dialog).findByRole('button', { name: '라벨 발행' }));

    const image = await within(dialog).findByRole('img', { name: 'B-01 라벨 1차' });
    expect(drawnLines(image.getAttribute('src'))).toEqual(
      expect.arrayContaining(['text:WH WH-01', 'text:#1']),
    );
    const post = requests.find(
      (request) => request.method === 'POST' && request.url.pathname === '/app/document-issues',
    );
    expect(post?.headers.get('Idempotency-Key')).toMatch(UUID_PATTERN);
    expect(JSON.parse(post?.body ?? '{}')).toEqual({
      documentTypeCode: 'LOCATION_LABEL',
      targets: [{ targetTypeCode: 'LOCATION', targetId: 2004 }],
    });
  });

  it('재발행은 사유를 받은 뒤 새 회차를 요청하고 그 그림으로 바꾼다', async () => {
    let issued: unknown[] = [labelIssue(7001, 1, 2004)];
    const { requests, user } = renderScreen(
      locationWriteRoutes(
        locationDetailRoute(locationFixtures[3]!),
        { match: isLabelList, respond: () => jsonResponse(listBody(issued)) },
        {
          match: (request) =>
            request.method === 'POST' && new URL(request.url).pathname === '/app/document-issues',
          respond: () => {
            issued = [labelIssue(7001, 1, 2004), labelIssue(7002, 2, 2004)];
            return jsonResponse({ items: [issued[1]], issuedCount: 1 }, { status: 201 });
          },
        },
      ),
      '?wh=1001',
    );

    const panel = await openLocationTab(user);
    await user.click(within(panel).getByRole('button', { name: 'B-01' }));
    const dialog = screen.getByRole('dialog');

    await user.click(await within(dialog).findByRole('button', { name: '재인쇄' }));
    const reason = screen.getByRole('dialog', { name: '라벨 재인쇄' });
    expect(within(reason).getByRole('button', { name: '재인쇄' })).toBeDisabled();
    await user.click(within(reason).getByRole('combobox', { name: '재인쇄 사유' }));
    await user.click(screen.getByRole('option', { name: '라벨 훼손' }));
    await user.click(within(reason).getByRole('button', { name: '재인쇄' }));

    expect(await within(dialog).findByRole('img', { name: 'B-01 라벨 2차' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: '라벨 재인쇄' })).not.toBeInTheDocument();
    const post = requests.find(
      (request) => request.method === 'POST' && request.url.pathname === '/app/document-issues',
    );
    expect(JSON.parse(post?.body ?? '{}')).toMatchObject({
      targets: [{ targetTypeCode: 'LOCATION', targetId: 2004 }],
      reissueReasonCode: 'DAMAGED',
    });
  });

  it('하위가 있는 위치(랙 · 구역)는 라벨 칸이 없다 — 라벨은 맨 아래 위치에만', async () => {
    const { requests, user } = renderScreen(
      locationWriteRoutes(locationDetailRoute(), {
        match: isLabelList,
        respond: () => jsonResponse(listBody([labelIssue(7005, 1, 2002)])),
      }),
      '?wh=1001',
    );

    const panel = await openLocationTab(user);
    await user.click(within(panel).getByRole('button', { name: 'A-01-01' }));
    const dialog = screen.getByRole('dialog', { name: '랙 수정' });
    await waitFor(() => expect(within(dialog).getByLabelText('행 (층 수)')).toBeInTheDocument());

    expect(within(dialog).queryByRole('button', { name: '라벨 발행' })).toBeNull();
    expect(within(dialog).queryByRole('img')).toBeNull();
    expect(requests.some((request) => request.url.pathname === '/app/document-issues')).toBe(false);
  });
});

const stagingLocation: Location = {
  ...locationFixtures[0]!,
  locationId: 2099,
  locationCode: 'SYS-STAGING',
  locationName: '적치 대기',
  locationLevelCode: 'ZONE',
  isLeaf: true,
  systemRoleCode: 'PUTAWAY_STAGING',
  aliasName: '입고 대기',
};

const systemLocationRoutes = (location: Location, ...extra: StubRoute[]): StubRoute[] => [
  warehouseListRoute(),
  warehouseDetailRoute(),
  locationListRoute([...locationFixtures, location]),
  ...lookupRoutes(),
  {
    match: (request) => isGet(request, `/mdm/locations/${String(location.locationId)}`),
    respond: () =>
      jsonResponse(
        { location, editability: { codeEditable: false, reason: 'SYSTEM_OWNED' } },
        { headers: { ETag: '"3"' } },
      ),
  },
  ...extra,
  noLabelRoute,
];

describe('WarehouseLocationScreen — 서버가 만든 위치', () => {
  it('적치 대기는 별칭만 고칠 수 있고 사용 중지 단추가 없다 — 저장하면 별칭이 실린다', async () => {
    const { requests, user } = renderScreen(
      systemLocationRoutes(stagingLocation, {
        match: (request) =>
          request.method === 'PUT' && new URL(request.url).pathname === '/mdm/locations/2099',
        respond: () => jsonResponse({ ...stagingLocation, aliasName: '입고 대기 2' }),
      }),
      '?wh=1001',
    );

    const panel = await openLocationTab(user);
    expect(within(panel).queryByRole('button', { name: 'SYS-STAGING' })).not.toBeInTheDocument();
    await user.click(within(panel).getByRole('button', { name: '입고 대기' }));

    const dialog = screen.getByRole('dialog');
    await waitFor(() =>
      expect(within(dialog).getByRole('button', { name: '별칭 수정' })).toBeEnabled(),
    );
    expect(within(dialog).getByLabelText('위치 코드')).toHaveTextContent('SYS-STAGING');
    expect(within(dialog).queryByRole('combobox', { name: '상위 위치' })).not.toBeInTheDocument();
    expect(
      within(dialog).queryByRole('button', { name: messages.common.deactivate }),
    ).not.toBeInTheDocument();

    await user.type(await aliasInput(user, dialog), ' 2');
    await user.click(within(dialog).getByRole('button', { name: '저장' }));
    expect(await screen.findByText('저장했습니다')).toBeInTheDocument();

    const put = requests.find(
      (request) => request.method === 'PUT' && request.url.pathname === '/mdm/locations/2099',
    );
    expect(JSON.parse(put?.body ?? '{}')).toMatchObject({
      locationName: '적치 대기',
      aliasName: '입고 대기 2',
    });
  });
});

const rowCheckbox = (panel: HTMLElement, code: string): HTMLElement =>
  within(within(panel).getByRole('button', { name: code }).closest('tr')!).getByRole('checkbox');

describe('WarehouseLocationScreen — 사용 중지 · 삭제는 구역 · 랙 단위', () => {
  it('랙 창에서 사용 중지하면 확인 뒤 그 랙에 :deactivate 를 상세 ETag 와 보낸다', async () => {
    const { requests, user } = renderScreen(
      locationWriteRoutes(locationDetailRoute(), {
        match: (request) =>
          request.method === 'POST' &&
          new URL(request.url).pathname === '/mdm/locations/2002:deactivate',
        respond: () => jsonResponse({ ...locationFixtures[1]!, isActive: false }),
      }),
      '?wh=1001',
    );

    const panel = await openLocationTab(user);
    await user.click(within(panel).getByRole('button', { name: 'A-01-01' }));
    const dialog = screen.getByRole('dialog', { name: '랙 수정' });
    expect(within(dialog).getByRole('button', { name: '삭제' })).toBeInTheDocument();
    const toggle = within(dialog).getByRole('button', { name: '사용 중지' });
    await waitFor(() => expect(toggle).toBeEnabled());
    await user.click(toggle);

    expect(requests.some((request) => request.url.pathname.endsWith(':deactivate'))).toBe(false);
    const confirm = screen.getByRole('dialog', { name: '위치 사용 중지' });
    expect(within(confirm).getByText('A-01-01')).toBeInTheDocument();
    expect(within(confirm).getByText('위치 2개가 함께 사용 중지됩니다.')).toBeInTheDocument();
    await user.click(within(confirm).getByRole('button', { name: '사용 중지' }));

    expect(await screen.findByText('저장했습니다')).toBeInTheDocument();
    const post = requests.find(
      (request) => request.url.pathname === '/mdm/locations/2002:deactivate',
    );
    expect(post?.headers.get('If-Match')).toBe('"5"');
    expect(screen.queryByRole('dialog', { name: '랙 수정' })).not.toBeInTheDocument();
  });
});

describe('WarehouseLocationScreen — 라벨 일괄 출력', () => {
  const cell = (locationId: number, code: string, isActive = true): Location => ({
    ...locationFixtures[2]!,
    locationId,
    parentLocationId: 2003,
    locationCode: code,
    isActive,
  });
  const withCells = [
    ...locationFixtures.map((item) =>
      item.locationId === 2003 ? { ...item, isLeaf: false } : item,
    ),
    cell(2010, 'A-01-01-01-01'),
    cell(2011, 'A-01-01-01-02'),
    cell(2012, 'A-01-01-01-03', false),
  ];

  const summaryTargetIds = (url: URL): number[] =>
    url.searchParams
      .getAll('targetIds')
      .flatMap((value) => value.split(','))
      .map(Number);

  const isSummary = (request: Request): boolean => isGet(request, '/app/document-issues/summary');
  const isIssue = (request: Request): boolean =>
    request.method === 'POST' && new URL(request.url).pathname === '/app/document-issues';

  const labelRoutes = (issuedIds: number[]): StubRoute[] => [
    warehouseListRoute(),
    warehouseDetailRoute(),
    locationListRoute(withCells),
    ...lookupRoutes(),
    {
      match: isSummary,
      respond: (request) =>
        jsonResponse({
          items: summaryTargetIds(new URL(request.url)).map((id) => ({
            targetTypeCode: 'LOCATION',
            targetId: Number(id),
            issueCount: issuedIds.includes(Number(id)) ? 1 : 0,
          })),
        }),
    },
    {
      match: isIssue,
      respond: async (request) => {
        const body = (await request.clone().json()) as { targets: { targetId: number }[] };
        const items = body.targets.map((target, index) =>
          labelIssue(7100 + index, 1, target.targetId),
        );
        return jsonResponse({ items, issuedCount: items.length }, { status: 201 });
      },
    },
    noLabelRoute,
  ];

  it('랙을 고르면 그 밑의 켜진 셀을 모아 발행하고 그림과 인쇄 단추를 보인다', async () => {
    const { requests, user } = renderScreen(labelRoutes([]), '?wh=1001');

    const panel = await openLocationTab(user);
    await user.click(rowCheckbox(panel, 'A-01-01'));
    await user.click(rowCheckbox(panel, 'B-01'));
    const print = await within(panel).findByRole('button', { name: '라벨 인쇄' });
    await user.click(print);

    const preview = await screen.findByRole('dialog', { name: '라벨 인쇄' });
    expect(
      drawnLines(
        within(preview).getByRole('img', { name: 'A-01-01-01-01 라벨 1차' }).getAttribute('src'),
      ),
    ).toContain('qr:A-01-01-01-01');
    expect(within(preview).getAllByRole('img')).toHaveLength(3);
    expect(within(preview).getAllByRole('link', { name: '이미지 다운로드' })).toHaveLength(3);
    expect(within(preview).getByRole('button', { name: '인쇄' })).toBeEnabled();

    const summary = requests.find((request) => request.url.pathname.endsWith('/summary'));
    expect(summaryTargetIds(summary!.url).sort()).toEqual([2004, 2010, 2011]);
    const post = requests.find((request) => request.method === 'POST');
    const body = JSON.parse(post?.body ?? '{}') as {
      documentTypeCode: string;
      targets: { targetTypeCode: string; targetId: number }[];
      reissueReasonCode?: string;
    };
    expect(body.documentTypeCode).toBe('LOCATION_LABEL');
    expect(body.targets.map((target) => target.targetId).sort()).toEqual([2004, 2010, 2011]);
    expect(body.targets.every((target) => target.targetTypeCode === 'LOCATION')).toBe(true);
    expect(body.reissueReasonCode).toBeUndefined();
  });

  it('이미 낸 것이 섞이면 건수를 알리고 사유를 받아 모두 다시 발행한다', async () => {
    const { requests, user } = renderScreen(labelRoutes([2010]), '?wh=1001');

    const panel = await openLocationTab(user);
    await user.click(rowCheckbox(panel, 'A-01-01'));
    const print = await within(panel).findByRole('button', { name: '라벨 인쇄' });
    await user.click(print);

    const reason = await screen.findByRole('dialog', { name: '라벨 재인쇄' });
    expect(within(reason).getByText('1건은 이미 발행했습니다.')).toBeInTheDocument();
    expect(requests.some((request) => request.method === 'POST')).toBe(false);
    await user.click(within(reason).getByRole('combobox', { name: '재인쇄 사유' }));
    await user.click(screen.getByRole('option', { name: '라벨 훼손' }));
    await user.click(within(reason).getByRole('button', { name: '재인쇄' }));

    expect(await screen.findByRole('dialog', { name: '라벨 인쇄' })).toBeInTheDocument();
    const post = requests.find((request) => request.method === 'POST');
    expect(JSON.parse(post?.body ?? '{}')).toMatchObject({ reissueReasonCode: 'DAMAGED' });
    expect(
      (JSON.parse(post?.body ?? '{}') as { targets: { targetId: number }[] }).targets.length,
    ).toBe(2);
  });
});

describe('WarehouseLocationScreen — 보관 품목', () => {
  const storedItems = [
    { itemId: 301, itemCode: 'ITEM-301', itemName: '볼트' },
    { itemId: 302, itemCode: 'ITEM-302', itemName: '너트' },
  ];

  const itemPickerRoute: StubRoute = {
    match: (request) => isGet(request, '/mdm/items'),
    respond: () =>
      jsonResponse(
        listBody([
          { itemId: 303, itemCode: 'ITEM-303', itemName: '와셔', isActive: true },
          { itemId: 301, itemCode: 'ITEM-301', itemName: '볼트', isActive: true },
        ]),
      ),
  };

  const itemsRoute = (items: unknown[]): StubRoute => ({
    match: isItemsList,
    respond: () => jsonResponse({ items }),
  });

  const isItemsPut = (request: Request): boolean =>
    request.method === 'PUT' && new URL(request.url).pathname === '/mdm/locations/2004/items';

  const itemsPutRoute = (respond: StubRoute['respond']): StubRoute => ({
    match: isItemsPut,
    respond,
  });

  const openLeaf = async (user: ReturnType<typeof userEvent.setup>): Promise<HTMLElement> => {
    const panel = await openLocationTab(user);
    await user.click(within(panel).getByRole('button', { name: 'B-01' }));
    return screen.getByRole('dialog');
  };

  const itemsSection = (dialog: HTMLElement): HTMLElement =>
    within(dialog).getByRole('region', { name: messages.warehouseLocation.itemsSection.title });

  it('보관 품목은 맨 아래 위치의 수정 창에만 있다', async () => {
    const { requests, user } = renderScreen(
      locationWriteRoutes(locationDetailRoute(locationFixtures[0]!)),
      '?wh=1001',
    );

    const panel = await openLocationTab(user);
    await user.click(within(panel).getByRole('button', { name: 'A-01' }));
    const dialog = screen.getByRole('dialog');
    await waitFor(() =>
      expect(within(dialog).getByRole('button', { name: '별칭 수정' })).toBeEnabled(),
    );

    expect(
      within(dialog).queryByRole('region', { name: messages.warehouseLocation.itemsSection.title }),
    ).toBeNull();
    expect(requests.some((request) => request.url.pathname.endsWith('/items'))).toBe(false);
  });

  it('창을 열면 지정 품목을 받아 목록으로 보이고 「품목 무관 / 지정 품목만」 단추는 없다', async () => {
    const { requests, user } = renderScreen(
      locationWriteRoutes(locationDetailRoute(locationFixtures[3]!), itemsRoute(storedItems)),
      '?wh=1001',
    );

    const dialog = await openLeaf(user);
    const section = itemsSection(dialog);

    expect(await within(section).findByText('ITEM-301')).toBeInTheDocument();
    expect(within(section).getByText('너트')).toBeInTheDocument();
    expect(within(section).queryByRole('button', { name: '지정 품목만' })).toBeNull();
    expect(within(section).queryByRole('button', { name: '품목 무관' })).toBeNull();
    expect(within(section).getByRole('heading')).toHaveTextContent(
      `${messages.warehouseLocation.itemsSection.title}2`,
    );
    expect(requests.some((request) => request.url.pathname === '/mdm/locations/2004/items')).toBe(
      true,
    );
    expect(within(dialog).getByRole('button', { name: '저장' })).toBeDisabled();
  });

  it('품목을 골라 더하고 빼면 저장이 그 목록을 멱등 키와 함께 PUT 으로 보낸다', async () => {
    const { requests, user } = renderScreen(
      locationWriteRoutes(
        locationDetailRoute(locationFixtures[3]!),
        itemPickerRoute,
        itemsPutRoute(() => jsonResponse({ items: [] })),
      ),
      '?wh=1001',
    );

    const dialog = await openLeaf(user);
    const section = itemsSection(dialog);
    await user.click(await within(section).findByRole('combobox', { name: '품목 추가' }));
    await user.click(await screen.findByRole('option', { name: /ITEM-303/ }));
    expect(
      requests
        .find((request) => request.url.pathname === '/mdm/items')
        ?.url.searchParams.get('itemTypeCode'),
    ).toBe('RAW_MATERIAL,SUBSIDIARY_MATERIAL');
    await user.click(within(section).getByRole('combobox', { name: '품목 추가' }));
    await user.click(await screen.findByRole('option', { name: /ITEM-301/ }));

    expect(within(section).getByText('와셔')).toBeInTheDocument();
    await user.click(within(section).getByRole('button', { name: 'ITEM-303 삭제' }));
    expect(within(section).queryByText('와셔')).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: '저장' }));
    expect(await screen.findByText('저장했습니다')).toBeInTheDocument();

    const put = requests.find(
      (request) => request.method === 'PUT' && request.url.pathname === '/mdm/locations/2004/items',
    );
    expect(JSON.parse(put?.body ?? '{}')).toEqual({ itemIds: [301] });
    expect(put?.headers.get('Idempotency-Key')).toMatch(UUID_PATTERN);
    expect(
      requests.some(
        (request) => request.method === 'PUT' && request.url.pathname === '/mdm/locations/2004',
      ),
    ).toBe(false);
  });

  it('지정 품목을 모두 빼면 빈 목록을 보내고 「지정 품목 없음」이 선다', async () => {
    const { requests, user } = renderScreen(
      locationWriteRoutes(
        locationDetailRoute(locationFixtures[3]!),
        itemsRoute(storedItems),
        itemsPutRoute(() => jsonResponse({ items: [] })),
      ),
      '?wh=1001',
    );

    const dialog = await openLeaf(user);
    const section = itemsSection(dialog);
    await within(section).findByText('ITEM-301');
    await user.click(within(section).getByRole('button', { name: 'ITEM-301 삭제' }));
    await user.click(within(section).getByRole('button', { name: 'ITEM-302 삭제' }));
    expect(within(section).queryByText('ITEM-301')).not.toBeInTheDocument();
    expect(
      within(section).getByText(messages.warehouseLocation.itemsSection.none),
    ).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: '저장' }));
    expect(await screen.findByText('저장했습니다')).toBeInTheDocument();

    const put = requests.find(
      (request) => request.method === 'PUT' && request.url.pathname === '/mdm/locations/2004/items',
    );
    expect(JSON.parse(put?.body ?? '{}')).toEqual({ itemIds: [] });
  });

  it('별칭과 품목을 함께 고치면 위치를 먼저 저장하고 품목을 이어 보낸다', async () => {
    const { requests, user } = renderScreen(
      locationWriteRoutes(
        locationDetailRoute(locationFixtures[3]!),
        itemsRoute(storedItems),
        {
          match: (request) =>
            request.method === 'PUT' && new URL(request.url).pathname === '/mdm/locations/2004',
          respond: () =>
            jsonResponse(
              { ...locationFixtures[3]!, aliasName: 'B 보관' },
              { headers: { ETag: '"6"' } },
            ),
        },
        itemsPutRoute(() => jsonResponse({ items: [] })),
      ),
      '?wh=1001',
    );

    const dialog = await openLeaf(user);
    const section = itemsSection(dialog);
    await within(section).findByText('ITEM-301');
    await user.type(await aliasInput(user, dialog), 'B 보관');
    await user.click(within(section).getByRole('button', { name: 'ITEM-301 삭제' }));
    await user.click(within(dialog).getByRole('button', { name: '저장' }));

    expect(await screen.findByText('저장했습니다')).toBeInTheDocument();
    const writes = requests
      .filter((request) => request.method === 'PUT')
      .map((request) => request.url.pathname);
    expect(writes).toEqual(['/mdm/locations/2004', '/mdm/locations/2004/items']);
    expect(screen.getAllByText('저장했습니다')).toHaveLength(1);
  });

  const restrictSwitch = (dialog: HTMLElement): HTMLElement =>
    within(dialog).getByRole('switch', {
      name: messages.warehouseLocation.itemsSection.restrict.label,
    });
  const locationPutRoute = (respond?: StubRoute['respond']): StubRoute => ({
    match: (request) =>
      request.method === 'PUT' && new URL(request.url).pathname === '/mdm/locations/2004',
    respond:
      respond ??
      ((request) =>
        request
          .clone()
          .json()
          .then((body: { itemRestricted?: boolean }) =>
            jsonResponse(
              { ...locationFixtures[3]!, itemRestricted: body.itemRestricted ?? false },
              { headers: { ETag: '"6"' } },
            ),
          )),
  });

  it('US2-8·Q26 켜고 저장하면 위치 수정에 itemRestricted=true 만 실린다(품목은 그대로)', async () => {
    const { requests, user } = renderScreen(
      locationWriteRoutes(
        locationDetailRoute(locationFixtures[3]!),
        itemsRoute(storedItems),
        locationPutRoute(),
      ),
      '?wh=1001',
    );

    const dialog = await openLeaf(user);
    await within(itemsSection(dialog)).findByText('ITEM-301');
    await user.click(restrictSwitch(dialog));
    await user.click(within(dialog).getByRole('button', { name: '저장' }));

    expect(await screen.findByText('저장했습니다')).toBeInTheDocument();
    const puts = requests.filter((request) => request.method === 'PUT');
    expect(puts.map((request) => request.url.pathname)).toEqual(['/mdm/locations/2004']);
    expect(JSON.parse(puts[0]?.body ?? '{}')).toMatchObject({ itemRestricted: true });
  });

  it('품목을 더하면서 켜면 품목을 먼저 저장하고 위치를 이어 보낸다 — 서버가 저장된 지정으로 켜기를 검사한다', async () => {
    const { requests, user } = renderScreen(
      locationWriteRoutes(
        locationDetailRoute(locationFixtures[3]!),
        itemPickerRoute,
        itemsPutRoute(() => jsonResponse({ items: [] })),
        locationPutRoute(),
      ),
      '?wh=1001',
    );

    const dialog = await openLeaf(user);
    const section = itemsSection(dialog);
    await user.click(await within(section).findByRole('combobox', { name: '품목 추가' }));
    await user.click(await screen.findByRole('option', { name: /ITEM-303/ }));
    await waitFor(() => expect(restrictSwitch(dialog)).toBeEnabled());
    await user.click(restrictSwitch(dialog));
    await user.click(within(dialog).getByRole('button', { name: '저장' }));

    expect(await screen.findByText('저장했습니다')).toBeInTheDocument();
    const writes = requests
      .filter((request) => request.method === 'PUT')
      .map((request) => request.url.pathname);
    expect(writes).toEqual(['/mdm/locations/2004/items', '/mdm/locations/2004']);
  });

  it('켠 위치를 끄면 itemRestricted=false 를 싣는다 — 끄기는 늘 된다', async () => {
    const restricted = { ...locationFixtures[3]!, hasItemRestriction: true, itemRestricted: true };
    const { requests, user } = renderScreen(
      locationWriteRoutes(
        locationDetailRoute(restricted),
        itemsRoute(storedItems),
        locationPutRoute(),
      ),
      '?wh=1001',
    );

    const dialog = await openLeaf(user);
    await within(itemsSection(dialog)).findByText('ITEM-301');
    expect(restrictSwitch(dialog)).toBeChecked();
    await user.click(restrictSwitch(dialog));
    await user.click(within(dialog).getByRole('button', { name: '저장' }));

    expect(await screen.findByText('저장했습니다')).toBeInTheDocument();
    const put = requests.find((request) => request.method === 'PUT');
    expect(JSON.parse(put?.body ?? '{}')).toMatchObject({ itemRestricted: false });
  });

  it('별칭만 고치면 itemRestricted 를 싣지 않는다', async () => {
    const { requests, user } = renderScreen(
      locationWriteRoutes(
        locationDetailRoute(locationFixtures[3]!),
        itemsRoute(storedItems),
        locationPutRoute(),
      ),
      '?wh=1001',
    );

    const dialog = await openLeaf(user);
    await within(itemsSection(dialog)).findByText('ITEM-301');
    await user.type(await aliasInput(user, dialog), 'B 보관');
    await user.click(within(dialog).getByRole('button', { name: '저장' }));

    expect(await screen.findByText('저장했습니다')).toBeInTheDocument();
    const put = requests.find((request) => request.method === 'PUT');
    expect(JSON.parse(put?.body ?? '{}')).not.toHaveProperty('itemRestricted');
  });

  const leafRack: Location = {
    ...locationFixtures[3]!,
    locationId: 2005,
    parentLocationId: 2004,
    locationCode: 'B-01-01',
    locationName: 'B구역 01열',
    locationLevelCode: 'RACK',
    isLeaf: true,
  };
  const leafRackLocations: Location[] = [
    ...locationFixtures.slice(0, 3),
    { ...locationFixtures[3]!, isLeaf: false },
    leafRack,
  ];
  const leafRackRoutes = (...extra: StubRoute[]): StubRoute[] => [
    warehouseListRoute(),
    warehouseDetailRoute(),
    locationListRoute(leafRackLocations),
    ...lookupRoutes(),
    locationDetailRoute(leafRack),
    ...extra,
    noLabelRoute,
    noItemsRoute,
  ];
  const isRackItemsPut = (request: { method: string; url: URL }): boolean =>
    request.method === 'PUT' && request.url.pathname === '/mdm/locations/2005/items';

  const openLeafRack = async (user: ReturnType<typeof userEvent.setup>): Promise<HTMLElement> => {
    const panel = await openLocationTab(user);
    await user.click(within(panel).getByRole('button', { name: 'B-01-01' }));
    return screen.getByRole('dialog', { name: '랙 수정' });
  };

  it('#1673 층 없는 랙은 랙 창에서 보관 품목을 지정해 저장한다 — 층은 0 그대로, 새 층을 만들지 않는다', async () => {
    const { requests, user } = renderScreen(
      leafRackRoutes(itemPickerRoute, {
        match: (request) =>
          request.method === 'PUT' && new URL(request.url).pathname === '/mdm/locations/2005/items',
        respond: () => jsonResponse({ items: [] }),
      }),
      '?wh=1001',
    );

    const dialog = await openLeafRack(user);
    expect(within(dialog).getByLabelText('행 (층 수)')).toHaveValue('0');
    const section = itemsSection(dialog);
    expect(within(section).getByRole('switch')).not.toBeChecked();
    await user.click(await within(section).findByRole('combobox', { name: '품목 추가' }));
    await user.click(await screen.findByRole('option', { name: /ITEM-303/ }));

    await waitFor(() => expect(within(dialog).getByRole('button', { name: '저장' })).toBeEnabled());
    await user.click(within(dialog).getByRole('button', { name: '저장' }));
    expect(await screen.findByText('저장했습니다')).toBeInTheDocument();

    const put = requests.find(isRackItemsPut);
    expect(JSON.parse(put?.body ?? '{}')).toEqual({ itemIds: [303] });
    expect(put?.headers.get('Idempotency-Key')).toMatch(UUID_PATTERN);
    expect(requests.some((request) => request.method === 'POST')).toBe(false);
    expect(requests.filter((request) => request.method === 'PUT')).toHaveLength(1);
  });

  it('FR-017c·Q26 랙 창에서 품목을 더하고 켜면 품목 PUT 뒤 위치 PUT(itemRestricted=true)', async () => {
    const { requests, user } = renderScreen(
      leafRackRoutes(
        itemPickerRoute,
        {
          match: (request) =>
            request.method === 'PUT' &&
            new URL(request.url).pathname === '/mdm/locations/2005/items',
          respond: () => jsonResponse({ items: [] }),
        },
        {
          match: (request) =>
            request.method === 'PUT' && new URL(request.url).pathname === '/mdm/locations/2005',
          respond: () =>
            jsonResponse({ ...leafRack, itemRestricted: true }, { headers: { ETag: '"6"' } }),
        },
      ),
      '?wh=1001',
    );

    const dialog = await openLeafRack(user);
    const section = itemsSection(dialog);
    await user.click(await within(section).findByRole('combobox', { name: '품목 추가' }));
    await user.click(await screen.findByRole('option', { name: /ITEM-303/ }));
    const toggle = within(section).getByRole('switch', {
      name: messages.warehouseLocation.itemsSection.restrict.label,
    });
    await waitFor(() => expect(toggle).toBeEnabled());
    await user.click(toggle);
    await waitFor(() => expect(within(dialog).getByRole('button', { name: '저장' })).toBeEnabled());
    await user.click(within(dialog).getByRole('button', { name: '저장' }));

    expect(await screen.findByText('저장했습니다')).toBeInTheDocument();
    const puts = requests.filter((request) => request.method === 'PUT');
    expect(puts.map((request) => request.url.pathname)).toEqual([
      '/mdm/locations/2005/items',
      '/mdm/locations/2005',
    ]);
    expect(JSON.parse(puts[1]?.body ?? '{}')).toMatchObject({ itemRestricted: true });
    expect(puts[1]?.headers.get('If-Match')).toBeTruthy();
  });

  it('#1673 층을 더하면 맨 아래가 아니게 되어 보관 품목 칸을 거두고 품목은 보내지 않는다', async () => {
    const { requests, user } = renderScreen(
      leafRackRoutes(itemPickerRoute, {
        match: (request) =>
          request.method === 'POST' && new URL(request.url).pathname === '/mdm/locations',
        respond: () =>
          jsonResponse(
            { ...leafRack, locationId: 2010, parentLocationId: 2005, locationCode: 'B-01-01-01' },
            { status: 201 },
          ),
      }),
      '?wh=1001',
    );

    const dialog = await openLeafRack(user);
    const section = itemsSection(dialog);
    await user.click(await within(section).findByRole('combobox', { name: '품목 추가' }));
    await user.click(await screen.findByRole('option', { name: /ITEM-303/ }));

    await user.clear(within(dialog).getByLabelText('행 (층 수)'));
    await user.type(within(dialog).getByLabelText('행 (층 수)'), '1');
    expect(
      within(dialog).queryByRole('region', { name: messages.warehouseLocation.itemsSection.title }),
    ).toBeNull();

    await waitFor(() => expect(within(dialog).getByRole('button', { name: '저장' })).toBeEnabled());
    await user.click(within(dialog).getByRole('button', { name: '저장' }));
    expect(await screen.findByText('저장했습니다')).toBeInTheDocument();
    expect(requests.some(isRackItemsPut)).toBe(false);
  });

  it('#1673 층이 있는 랙의 랙 창에는 보관 품목 칸이 없다', async () => {
    const { requests, user } = renderScreen(locationWriteRoutes(locationDetailRoute()), '?wh=1001');

    const panel = await openLocationTab(user);
    await user.click(within(panel).getByRole('button', { name: 'A-01-01' }));
    const dialog = screen.getByRole('dialog', { name: '랙 수정' });
    expect(within(dialog).getByLabelText('행 (층 수)')).toHaveValue('1');
    expect(
      within(dialog).queryByRole('region', { name: messages.warehouseLocation.itemsSection.title }),
    ).toBeNull();
    expect(requests.some((request) => request.url.pathname.endsWith('/items'))).toBe(false);
  });
});

describe('WarehouseLocationScreen — + 재공창고(사용자 지시 2026-12-10)', () => {
  const plants = plantFixtures.map((plant) => ({ ...plant, businessUnitId: 21 }));

  const inProcessRoute = (items: Warehouse[] = []): StubRoute => ({
    match: (request) =>
      isGet(request, '/mdm/warehouses') &&
      new URL(request.url).searchParams.get('warehouseTypeCode') === 'IN_PROCESS',
    respond: () => jsonResponse(listBody(items)),
  });

  const created: Warehouse = {
    ...warehouseFixtures[0]!,
    warehouseId: 1900,
    warehouseCode: 'WIP-PLT-01',
    warehouseName: '재공창고',
    warehouseTypeCode: 'IN_PROCESS',
    locationPrefix: 'Q8RT',
  };

  it('목록 제목 줄 [재공창고]로 연 창은 공장 · 코드 · 이름을 채우고, 재공창고 유형으로 등록한 뒤 그 창고를 고른다', async () => {
    const { requests, user } = renderScreen([
      inProcessRoute(),
      {
        match: (request) =>
          request.method === 'POST' && new URL(request.url).pathname === '/mdm/warehouses',
        respond: () => jsonResponse(created, { status: 201 }),
      },
      warehouseDetailRoute(created),
      warehouseListRoute(),
      locationListRoute([]),
      ...lookupRoutes(undefined, plants),
    ]);

    await user.click(await screen.findByRole('button', { name: '재공창고' }));
    const dialog = await screen.findByRole('dialog', { name: '재공창고 추가' });

    expect(within(dialog).getByText(messages.warehouseLocation.warehouseCreate.note)).toBeTruthy();
    await waitFor(() => {
      expect(within(dialog).getByLabelText(/창고 코드/)).toHaveProperty('value', 'WIP-PLT-01');
    });
    expect(within(dialog).getByLabelText(/창고명/)).toHaveProperty('value', '재공창고');

    await user.click(within(dialog).getByRole('button', { name: '추가' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: '재공창고 추가' })).toBeNull();
    });
    const post = requests.find(
      (request) => request.method === 'POST' && request.url.pathname === '/mdm/warehouses',
    );
    expect(JSON.parse(post?.body ?? '{}')).toEqual({
      plantId: 11,
      businessUnitId: 21,
      warehouseCode: 'WIP-PLT-01',
      warehouseName: '재공창고',
      warehouseTypeCode: 'IN_PROCESS',
      isExternal: false,
      isDefect: false,
    });
    await waitFor(() => {
      expect(requests.some((request) => request.url.pathname === '/mdm/warehouses/1900')).toBe(
        true,
      );
    });
  });
});
