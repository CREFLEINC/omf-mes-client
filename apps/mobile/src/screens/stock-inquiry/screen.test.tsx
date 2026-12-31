import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { runBackStep } from '../../patterns/back-step';
import { StockInquiryScreen } from './screen';

vi.mock('../../patterns/error-tone', () => ({ playErrorTone: () => undefined }));

const token = vi.hoisted(() => ({ value: null as string | null }));
vi.mock('../../patterns/device-token', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../patterns/device-token')>();

  return { ...original, currentDeviceToken: () => token.value ?? original.currentDeviceToken() };
});

const tokenFor = (terminalId: number): string =>
  `x.${btoa(JSON.stringify({ sub: String(terminalId) })).replaceAll('=', '')}.y`;

const page = (total: number) => ({
  page: 1,
  size: 200,
  total,
  totalElements: total,
  totalPages: 1,
});

const balance = (over: Record<string, unknown>) => ({
  groupBy: 'ITEM',
  warehouseId: 21,
  itemId: 1,
  ownershipTypeCode: 'OWN',
  onHandQty: 0,
  reservedQty: 0,
  pickedQty: 0,
  blockedQty: 0,
  inTransitQty: 0,
  availableQty: 0,
  uomId: 7,
  ...over,
});

const LOTS = [
  { lotId: 902, lotNo: 'LOT-B-2', itemId: 2 },
  { lotId: 903, lotNo: 'LOT-B-3', itemId: 2 },
];

const placeOfLot = (lotId: number) =>
  balance({
    groupBy: 'LOCATION',
    itemId: 2,
    itemCode: 'B-200',
    itemName: '고무 패킹',
    lotId,
    lotNo: `LOT-B-${String(lotId - 900)}`,
    warehouseId: lotId === 903 ? 31 : 21,
    warehouseName: lotId === 903 ? '다른 자재창고' : '자재창고',
    locationId: lotId,
    locationCode: `PLACE-${String(lotId)}`,
    onHandQty: 20,
    availableQty: 20,
  });

const place = (over: Record<string, unknown>) => ({
  locationId: 0,
  warehouseId: 21,
  parentLocationId: null,
  locationCode: '',
  locationName: '',
  aliasName: null,
  isActive: true,
  isLeaf: true,
  locationLevelCode: 'RACK',
  systemRoleCode: null,
  hasItemRestriction: false,
  itemRestricted: false,
  ...over,
});

const PLACES = [
  place({ locationId: 5, parentLocationId: 4, locationCode: 'WH21-A-01', aliasName: 'A1.1' }),
  place({ locationId: 6, parentLocationId: 4, locationCode: 'WH21-A-02', aliasName: 'A1.2' }),
  place({
    locationId: 4,
    parentLocationId: 3,
    locationCode: 'WH21-A',
    aliasName: 'A1',
    isLeaf: false,
  }),
  place({ locationId: 3, locationCode: 'WH21', aliasName: 'A 구역', isLeaf: false }),
  place({ locationId: 8, locationCode: 'WH21-B', aliasName: 'B1' }),
  place({ locationId: 9, warehouseId: 31, locationCode: 'WH31-A', aliasName: 'C1' }),
];

interface Options {
  noWarehouse?: boolean;
  elsewhereFail?: boolean;
  lotRow?: Record<string, unknown>;
  placesFail?: boolean;
  alsoAt?: ReturnType<typeof placeOfLot>[];
  asked?: string[];
}

const routes = (options: Options = {}): StubRoute[] => [
  {
    match: (req) => new URL(req.url).pathname === '/mdm/terminals/55',
    respond: () =>
      jsonResponse(
        options.noWarehouse === true
          ? { terminalId: 55, warehouseId: null, warehouseName: null }
          : { terminalId: 55, warehouseId: 21, warehouseName: '자재창고' },
      ),
  },
  {
    match: (req) => new URL(req.url).pathname === '/mdm/locations',
    respond: (req) => {
      const params = new URL(req.url).searchParams;
      const code = params.get('locationCode');
      const items =
        code === null
          ? PLACES.filter((each) => String(each.warehouseId) === params.get('warehouseId'))
          : PLACES.filter((each) => each.locationCode === code);

      return jsonResponse({ items, page: page(items.length) });
    },
  },
  {
    match: (req) => new URL(req.url).pathname === '/mdm/items',
    respond: (req) => {
      const items =
        new URL(req.url).searchParams.get('q') === 'c-300'
          ? [{ itemId: 3, itemCode: 'C-300', itemName: '볼트', baseUomId: 7 }]
          : [];

      return jsonResponse({ items, page: page(items.length) });
    },
  },
  {
    match: (req) => new URL(req.url).pathname === '/mdm/warehouses',
    respond: () =>
      jsonResponse({
        items: [
          { warehouseId: 21, warehouseCode: 'WH21', warehouseName: '자재창고' },
          { warehouseId: 31, warehouseCode: 'WH31', warehouseName: '다른 자재창고' },
        ],
        page: page(2),
      }),
  },
  {
    match: (req) => new URL(req.url).pathname === '/mdm/uoms',
    respond: () => jsonResponse({ items: [{ uomId: 7, uomCode: 'KG' }], page: page(1) }),
  },
  {
    match: (req) => new URL(req.url).pathname === '/trace/lots',
    respond: (req) => {
      const lotNo = new URL(req.url).searchParams.get('lotNo');

      return jsonResponse({
        items: LOTS.filter((lot) => lot.lotNo === lotNo),
        page: page(1),
      });
    },
  },
  {
    match: (req) => /^\/trace\/lots\/\d+\/holds$/u.test(new URL(req.url).pathname),
    respond: () => jsonResponse({ items: [] }),
  },
  {
    match: (req) => new URL(req.url).pathname === '/inventory/balances',
    respond: (req) => {
      const params = new URL(req.url).searchParams;
      options.asked?.push(params.toString());

      const lotId = params.get('lotId');

      if (lotId !== null) {
        return jsonResponse({
          items: [placeOfLot(Number(lotId)), ...(options.alsoAt ?? [])],
          page: page(1),
          summary: {},
        });
      }

      if (params.get('groupBy') === 'ITEM') {
        const items = [
          balance({
            itemId: 2,
            itemCode: 'B-200',
            itemName: '고무 패킹',
            onHandQty: 30,
            inTransitQty: 60,
          }),
          balance({ itemId: 1, itemCode: 'A-100', itemName: '스틸 브래킷', onHandQty: 1200 }),
        ];
        return jsonResponse({ items, page: page(items.length), summary: {} });
      }

      if (options.placesFail === true && params.get('itemId') === null) {
        return jsonResponse({ errors: [] }, { status: 400 });
      }

      if (options.elsewhereFail === true && params.get('warehouseId') === null) {
        return jsonResponse({ errors: [] }, { status: 500 });
      }

      const rows = [
        balance({
          groupBy: 'LOCATION',
          itemId: 2,
          lotId: 901,
          lotNo: 'LOT-B-1',
          itemCode: 'B-200',
          itemName: '고무 패킹',
          locationId: 5,
          locationCode: 'WH21-A-01',
          locationName: 'WH21-A-01',
          locationAliasName: 'A1.1',
          onHandQty: 10,
        }),
        balance({
          groupBy: 'LOCATION',
          itemId: 2,
          lotId: 902,
          lotNo: 'LOT-B-2',
          itemCode: 'B-200',
          itemName: '고무 패킹',
          locationId: 6,
          locationCode: 'WH21-A-02',
          onHandQty: 20,
          ...options.lotRow,
        }),
        ...[
          { itemId: 2, lotId: 911, lotNo: 'LOT-B-11', onHandQty: 40, availableQty: 40 },
          { itemId: 2, lotId: 912, lotNo: 'LOT-B-12', onHandQty: 5, availableQty: 0 },
          { itemId: 3, lotId: 913, lotNo: 'LOT-C-13', onHandQty: 8, availableQty: 8 },
        ].map((each) =>
          balance({
            groupBy: 'LOCATION',
            itemCode: each.itemId === 2 ? 'B-200' : 'C-300',
            itemName: each.itemId === 2 ? '고무 패킹' : '볼트',
            warehouseId: 31,
            warehouseName: '다른 자재창고',
            locationId: 9,
            locationCode: 'WH31-A',
            ...each,
          }),
        ),
      ];
      const items = rows.filter((row) =>
        (['warehouseId', 'itemId', 'locationId'] as const).every((key) => {
          const wanted = params.get(key);

          return wanted === null || String((row as Record<string, unknown>)[key]) === wanted;
        }),
      );
      return jsonResponse({ items, page: page(items.length), summary: {} });
    },
  },
];

const mount = (options: Options = {}) =>
  renderWithProviders(
    <MemoryRouter>
      <StockInquiryScreen />
    </MemoryRouter>,
    { fetch: createStubFetch(routes(options)) },
  );

const cellsOf = (region: HTMLElement): (string | null)[][] =>
  within(region)
    .getAllByRole('row')
    .filter((row) => within(row).queryAllByRole('cell').length > 0)
    .map((row) =>
      within(row)
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    );

const BackButton = () => (
  <button
    type="button"
    onClick={() => {
      runBackStep();
    }}
  >
    뒤로
  </button>
);

beforeEach(() => {
  token.value = tokenFor(55);
});

describe('재고 조회', () => {
  it('이 PDA 창고의 품목을 코드 차례로 보이고, 창고 번호로 묻는다', async () => {
    const asked: string[] = [];
    mount({ asked });

    const table = await screen.findByRole('table');
    const [, first, second] = within(table).getAllByRole('rowgroup');
    expect(first).toHaveTextContent('A-100');
    expect(first).toHaveTextContent('1,200');
    expect(second).toHaveTextContent('B-200');
    expect(asked[0]).toContain('warehouseId=21');
    expect(asked[0]).toContain('groupBy=ITEM');
  });

  it('받기 전 이동 중 수량은 현재고와 섞지 않고 품목 칸에 따로 보인다', async () => {
    mount();

    const table = await screen.findByRole('table');
    const headers = within(table)
      .getAllByRole('columnheader')
      .map((cell) => cell.textContent);
    expect(headers).toEqual(['No', '품목', '위치', '현재고']);
    const [, first, second] = within(table).getAllByRole('rowgroup');
    expect(first).not.toHaveTextContent('이동 중');
    expect(second).toHaveTextContent('이동 중 60 KG');
  });

  it('한 품목이 여러 위치에 있으면 첫 줄부터 위치마다 한 행으로 나누고 맨 아래에 합계를 보인다', async () => {
    mount();

    const table = await screen.findByRole('table');
    const stock = within(table).getAllByRole('rowgroup')[2] as HTMLElement;
    expect(cellsOf(stock)).toEqual([
      ['2', 'B-200고무 패킹이동 중 60 KG', 'A1.1', '10KG'],
      ['WH21-A-02', '20KG'],
      ['합계', '30KG'],
    ]);
  });

  it('위치가 한 곳이면 위치와 수량을 한 행에 보이고 합계는 두지 않는다', async () => {
    mount({ lotRow: { locationId: 5, locationCode: 'WH21-A-01', locationAliasName: 'A1.1' } });

    const table = await screen.findByRole('table');
    const stock = within(table).getAllByRole('rowgroup')[2] as HTMLElement;
    expect(cellsOf(stock)).toEqual([['2', 'B-200고무 패킹이동 중 60 KG', 'A1.1', '30KG']]);
  });

  it('위치별 재고를 받지 못하면 알리고 품목 합계를 보인다', async () => {
    mount({ placesFail: true });

    const table = await screen.findByRole('table');
    expect(screen.getByText(/위치별 재고를 불러오지 못해/)).toBeInTheDocument();
    const stock = within(table).getAllByRole('rowgroup')[2] as HTMLElement;
    expect(cellsOf(stock)[0]).toEqual(['2', 'B-200고무 패킹이동 중 60 KG', '—', '30KG']);
  });

  it('찾기 칸 글자로 품목을 거른다', async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByRole('table');

    await user.type(screen.getByRole('searchbox'), '패킹');

    expect(screen.getByRole('button', { name: /B-200/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /A-100/ })).toBeNull();
  });

  it('위치 이름으로 품목을 거르고, 엔터를 눌러도 LOT 으로 묻지 않으며, 지우면 모두 보인다', async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByRole('table');

    await user.type(screen.getByRole('searchbox'), 'a1.1{Enter}');

    expect(screen.getByRole('button', { name: /B-200/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /A-100/ })).toBeNull();
    expect(screen.queryByText(/맞는 품목이나 LOT이 없습니다/)).toBeNull();

    await user.click(screen.getByRole('button', { name: '검색어 지우기' }));

    expect(await screen.findByRole('button', { name: /A-100/ })).toBeInTheDocument();
  });

  it('품목을 누르면 위치별로 묶은 LOT 표로 들어간다', async () => {
    const user = userEvent.setup();
    mount();
    await user.click(await screen.findByRole('button', { name: /B-200 고무 패킹 LOT 보기/ }));

    const lots = await screen.findByRole('region', { name: 'LOT' });
    await within(lots).findByText('LOT-B-1');
    expect(
      within(lots)
        .getAllByRole('rowheader')
        .map((cell) => cell.textContent),
    ).toEqual(['A1.1LOT 110KG', 'WH21-A-02LOT 120KG']);
  });

  const scan = (user: ReturnType<typeof userEvent.setup>, value: string) =>
    user.type(screen.getByLabelText('LOT 또는 위치 라벨 스캔'), `${value}{Enter}`);

  const sameItem = () => screen.findByRole('region', { name: '같은 품목 LOT' });

  it('여러 창고에 있는 LOT 은 이 기기 창고의 줄에도 창고 코드를 붙인다', async () => {
    const user = userEvent.setup();
    mount({ alsoAt: [Object.assign(placeOfLot(902), { warehouseId: 31, locationId: 990 })] });

    await scan(user, 'LOT-B-2');

    expect(await screen.findByText('WH21')).toBeInTheDocument();
    expect(await screen.findByText('WH31')).toBeInTheDocument();
  });

  it('LOT 라벨을 스캔하면 보관 위치를 먼저 보이고, 이 창고의 같은 품목 LOT 에 그 줄을 표시한다', async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByRole('table');

    await scan(user, 'LOT-B-2');

    const places = await screen.findByRole('list', { name: '위치' });
    expect(within(places).getByText('PLACE-902')).toBeInTheDocument();
    const current = within(await sameItem())
      .getAllByRole('row')
      .filter((row) => row.getAttribute('data-current') === 'true');
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveTextContent('LOT-B-2');
  });

  it('다른 창고에 있는 LOT 을 스캔해도 그 창고와 위치를 보인다', async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByRole('table');

    await scan(user, 'LOT-B-3');

    const places = await screen.findByRole('list', { name: '위치' });
    expect(within(places).getByText('WH31')).toBeInTheDocument();
    expect(within(places).getByText('PLACE-903')).toBeInTheDocument();
  });

  it('찾기 칸에 LOT 번호를 넣어도 같은 결과를 보이고, 돌아가면 찾기 칸을 비운다', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <MemoryRouter>
        <StockInquiryScreen />
        <BackButton />
      </MemoryRouter>,
      { fetch: createStubFetch(routes()) },
    );
    await screen.findByRole('table');

    await user.type(screen.getByRole('searchbox'), 'LOT-B-2{Enter}');
    await screen.findByText('PLACE-902');
    await user.click(screen.getByRole('button', { name: '뒤로' }));

    expect(await screen.findByRole('searchbox')).toHaveValue('');
    expect(screen.queryByText('PLACE-902')).toBeNull();
  });

  it('찾는 품목도 LOT 도 없으면 목록을 둔 채 알린다', async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByRole('table');

    await user.type(screen.getByRole('searchbox'), 'NOPE-1{Enter}');

    expect(await screen.findByText('NOPE-1에 맞는 품목이나 LOT이 없습니다')).toBeInTheDocument();
    expect(screen.getByRole('searchbox')).toHaveValue('NOPE-1');
  });

  it('같은 LOT 을 다시 스캔하면 위치를 새로 묻는다', async () => {
    const user = userEvent.setup();
    const asked: string[] = [];
    mount({ asked });
    await screen.findByRole('table');
    const askedPlaces = () => asked.filter((each) => each.includes('lotId=902')).length;

    await scan(user, 'LOT-B-2');
    await screen.findByText('PLACE-902');
    expect(askedPlaces()).toBe(1);
    await scan(user, 'LOT-B-2');

    await waitFor(() => {
      expect(askedPlaces()).toBe(2);
    });
  });

  it('창고가 지정되지 않은 기기는 창고 재고를 묻지 않고, LOT 위치는 스캔해 볼 수 있다', async () => {
    const user = userEvent.setup();
    const asked: string[] = [];
    mount({ noWarehouse: true, asked });

    expect(await screen.findByText(/창고가 지정되지 않은 기기입니다/)).toBeTruthy();
    expect(asked).toHaveLength(0);

    await scan(user, 'LOT-B-2');

    expect(await screen.findByText('PLACE-902')).toBeInTheDocument();
    expect(asked.every((each) => each.includes('lotId=902'))).toBe(true);
    expect(screen.queryByRole('region', { name: '같은 품목 LOT' })).toBeNull();
  });

  const headersOf = (region: HTMLElement): (string | null)[] =>
    within(region)
      .getAllByRole('columnheader')
      .filter((cell) => cell.getAttribute('scope') === 'col')
      .map((cell) => cell.textContent);

  const keptItems = () => screen.findByRole('region', { name: '보관 중인 품목' });

  const openKept = async (user: ReturnType<typeof userEvent.setup>, name: RegExp) => {
    await user.click(await within(await keptItems()).findByRole('button', { name }));

    return screen.findByRole('region', { name: '이 위치의 LOT' });
  };

  describe('위치 라벨', () => {
    it('위치 라벨을 스캔하면 품목마다 LOT 수와 총 수량을 보이고, 품목을 누르면 LOT 을 보인다', async () => {
      const user = userEvent.setup();
      const asked: string[] = [];
      mount({ asked });
      await screen.findByRole('table');

      await scan(user, 'WH21-A-01');

      const kept = await keptItems();
      expect(screen.getByText('A1.1')).toBeInTheDocument();
      await waitFor(() => {
        expect(cellsOf(kept)).toEqual([['1', 'B-200고무 패킹', '1', '10KG']]);
      });
      expect(headersOf(kept)).toEqual(['No', '품목', 'LOT 수', '총 수량']);
      expect(asked.at(-1)).toContain('locationId=5');
      expect(screen.queryByRole('searchbox')).toBeNull();
      expect(screen.queryByText('LOT-B-1')).toBeNull();

      const lots = await openKept(user, /B-200 고무 패킹 LOT 보기/);

      expect(cellsOf(lots)).toEqual([['1', 'LOT-B-1', '10KG']]);
      expect(headersOf(lots)).toEqual(['No', 'LOT', '수량']);
      expect(screen.getByText('A1.1')).toBeInTheDocument();
      expect(screen.queryByRole('region', { name: '보관 중인 품목' })).toBeNull();
    });

    it('하위 위치가 있는 라벨은 하위 위치의 재고를 모두 더하고, LOT 을 위치별로 묶는다', async () => {
      const user = userEvent.setup();
      mount();
      await screen.findByRole('table');

      await scan(user, 'WH21');

      const kept = await keptItems();
      await waitFor(() => {
        expect(cellsOf(kept)).toEqual([['1', 'B-200고무 패킹', '2', '30KG']]);
      });

      expect(cellsOf(await openKept(user, /B-200/))).toEqual([
        ['1', 'LOT-B-1', '10KG'],
        ['2', 'LOT-B-2', '20KG'],
      ]);
    });

    it('다른 창고의 위치는 창고도 함께 보인다', async () => {
      const user = userEvent.setup();
      mount();
      await screen.findByRole('table');

      await scan(user, 'WH31-A');

      expect(await screen.findByText('WH31 다른 자재창고')).toBeInTheDocument();
      const kept = await keptItems();
      await waitFor(() => {
        expect(cellsOf(kept).map((cells) => [cells[1], cells[3]])).toEqual([
          ['B-200고무 패킹', '45KG'],
          ['C-300볼트', expect.any(String)],
        ]);
      });
    });

    it('LOT 에서 뒤로 가면 보던 곳의 품목 목록으로, 한 번 더 가면 재고 품목으로 돌아간다', async () => {
      const user = userEvent.setup();
      renderWithProviders(
        <MemoryRouter>
          <div data-testid="scroller" style={{ overflowY: 'auto' }}>
            <StockInquiryScreen />
          </div>
          <BackButton />
        </MemoryRouter>,
        { fetch: createStubFetch(routes()) },
      );
      await screen.findByRole('table');
      const scroller = screen.getByTestId('scroller');

      scroller.scrollTop = 120;
      await scan(user, 'WH21');
      const kept = await keptItems();
      await within(kept).findByRole('button', { name: /B-200/ });
      expect(scroller.scrollTop).toBe(0);

      scroller.scrollTop = 300;
      await openKept(user, /B-200/);
      expect(scroller.scrollTop).toBe(0);

      await user.click(screen.getByRole('button', { name: '뒤로' }));
      await keptItems();
      expect(scroller.scrollTop).toBe(300);

      await user.click(screen.getByRole('button', { name: '뒤로' }));
      await screen.findByRole('region', { name: '재고 품목' });
      expect(scroller.scrollTop).toBe(120);
    });

    it('품목의 LOT 을 보다가 다른 위치를 스캔하면 그 위치의 품목 목록부터 보인다', async () => {
      const user = userEvent.setup();
      mount();
      await screen.findByRole('table');

      await scan(user, 'WH21');
      await openKept(user, /B-200/);
      await scan(user, 'WH31-A');

      expect(await screen.findByText('WH31 다른 자재창고')).toBeInTheDocument();
      expect(await keptItems()).toBeInTheDocument();
      expect(screen.queryByRole('region', { name: '이 위치의 LOT' })).toBeNull();
    });

    it('재고가 없는 위치는 없다고 알리고, 뒤로 가면 품목 목록으로 돌아간다', async () => {
      const user = userEvent.setup();
      renderWithProviders(
        <MemoryRouter>
          <StockInquiryScreen />
          <BackButton />
        </MemoryRouter>,
        { fetch: createStubFetch(routes()) },
      );
      await screen.findByRole('table');

      await scan(user, 'WH21-B');
      expect(await screen.findByText('이 위치에 재고가 없습니다')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: '뒤로' }));

      expect(await screen.findByRole('region', { name: '재고 품목' })).toBeInTheDocument();
    });

    it('창고가 지정되지 않은 기기도 위치를 스캔해 볼 수 있다', async () => {
      const user = userEvent.setup();
      mount({ noWarehouse: true });
      await screen.findByText(/창고가 지정되지 않은 기기입니다/);

      await scan(user, 'WH21-A-01');

      expect(await screen.findByText('WH21 자재창고')).toBeInTheDocument();
      const lots = await openKept(user, /B-200/);
      await waitFor(() => {
        expect(cellsOf(lots)).toEqual([['1', 'LOT-B-1', '10KG']]);
      });
    });

    it('LOT 도 위치도 아니면 목록을 둔 채 알린다', async () => {
      const user = userEvent.setup();
      mount();
      await screen.findByRole('table');

      await scan(user, 'NOPE-1');

      expect(
        await screen.findByText('등록되지 않은 LOT이나 위치입니다. 스캔한 번호: NOPE-1'),
      ).toBeInTheDocument();
      expect(screen.getByRole('region', { name: '재고 품목' })).toBeInTheDocument();
    });
  });

  describe('LOT 상태와 다른 창고 재고', () => {
    const openItem = async (user: ReturnType<typeof userEvent.setup>) => {
      await user.click(await screen.findByRole('button', { name: /B-200 고무 패킹 LOT 보기/ }));

      const lots = await screen.findByRole('region', { name: 'LOT' });
      await within(lots).findByText('LOT-B-1');

      return lots;
    };

    it('모두 정상이면 상태 열을 두지 않는다', async () => {
      const user = userEvent.setup();
      mount();

      expect(cellsOf(await openItem(user)).map((cells) => cells.length)).toEqual([3, 3]);
    });

    it('정상이 아닌 LOT 이 있으면 그 LOT 에만 상태를 보인다', async () => {
      const user = userEvent.setup();
      mount({ lotRow: { qualityStatusCode: 'DEFECTIVE', blockedQty: 20 } });

      const lots = await openItem(user);
      expect(cellsOf(lots).map((cells) => cells[2])).toEqual(['', '불량']);
    });

    it('품목을 열면 다른 창고의 재고를 창고별로 더해 보인다', async () => {
      const user = userEvent.setup();
      mount();
      await openItem(user);

      const elsewhere = await screen.findByRole('list', { name: '다른 창고 재고' });
      await within(elsewhere).findByText('WH31');
      expect(elsewhere).toHaveTextContent(/^다른 창고WH31가용 40 45 KG$/);
    });

    it('다른 창고에 없으면 없다고 알린다', async () => {
      const user = userEvent.setup();
      mount();
      await user.click(await screen.findByRole('button', { name: /A-100/ }));

      expect(await screen.findByText('다른 창고에 재고가 없습니다')).toBeInTheDocument();
      expect(screen.queryByRole('list', { name: '다른 창고 재고' })).toBeNull();
    });

    it('다른 창고 재고를 받지 못하면 없다고 하지 않고 알린다', async () => {
      const user = userEvent.setup();
      mount({ elsewhereFail: true });
      await openItem(user);

      expect(await screen.findByText('다른 창고의 재고를 불러오지 못했습니다')).toBeInTheDocument();
      expect(screen.queryByText('다른 창고에 재고가 없습니다')).toBeNull();
    });

    it('이 창고에 없는 품목도 품목코드를 입력하면 다른 창고 재고를 보인다', async () => {
      const user = userEvent.setup();
      mount();
      await screen.findByRole('table');

      await user.type(screen.getByRole('searchbox'), 'c-300{Enter}');

      const elsewhere = await screen.findByRole('list', { name: '다른 창고 재고' });
      await within(elsewhere).findByText('WH31');
      expect(elsewhere).toHaveTextContent(/^다른 창고WH318 KG$/);
      expect(screen.getByText('볼트')).toBeInTheDocument();
      expect(screen.getByText('0')).toBeInTheDocument();
      expect(await screen.findByText('이 창고에 이 품목의 재고가 없습니다')).toBeInTheDocument();
    });
  });
});
