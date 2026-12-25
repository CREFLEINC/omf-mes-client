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

interface Options {
  noWarehouse?: boolean;
  placesFail?: boolean;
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
        return jsonResponse({ items: [placeOfLot(Number(lotId))], page: page(1), summary: {} });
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

      const items = [
        balance({
          groupBy: 'LOCATION',
          itemId: 2,
          lotId: 901,
          lotNo: 'LOT-B-1',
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
          locationId: 6,
          locationCode: 'WH21-A-02',
          onHandQty: 20,
        }),
      ];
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
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows[0]?.textContent).toContain('A-100');
    expect(rows[0]?.textContent).toContain('1,200');
    expect(rows[1]?.textContent).toContain('B-200');
    expect(asked[0]).toContain('warehouseId=21');
    expect(asked[0]).toContain('groupBy=ITEM');
  });

  it('찾기 칸은 이름표를 칸 안 글자로 두고, 본문에 창고 이름 줄을 두지 않는다', async () => {
    mount();
    await screen.findByRole('table');

    const search = screen.getByRole('searchbox', { name: '품목코드, 품목명, LOT No.' });

    expect(search).toHaveAttribute('placeholder', '품목코드, 품목명, LOT No.');
    expect(search.closest('.line-field')).not.toBeNull();
    expect(screen.queryByText('자재창고')).toBeNull();
  });

  it('받기 전 이동 중 수량은 현재고와 섞지 않고 품목 칸에 따로 보인다', async () => {
    mount();

    const table = await screen.findByRole('table');
    const headers = within(table)
      .getAllByRole('columnheader')
      .map((cell) => cell.textContent);
    expect(headers).toEqual(['No', '품목', '위치', '현재고']);
    const [first, second] = within(table).getAllByRole('row').slice(1);
    expect(first).not.toHaveTextContent('이동 중');
    expect(within(second as HTMLElement).getAllByRole('cell')[1]).toHaveTextContent(
      '이동 중 60 KG',
    );
  });

  it('한 품목이 여러 위치에 있으면 위치마다 한 행으로 나누고 합계를 함께 보인다', async () => {
    mount();

    const table = await screen.findByRole('table');
    const [, first, second] = within(table).getAllByRole('row').slice(1);
    const cells = within(first as HTMLElement).getAllByRole('cell');
    expect(cells[1]).toHaveTextContent('합계 30 KG');
    expect(cells[2]).toHaveTextContent('A1.1(WH21-A-01)');
    expect(cells[3]).toHaveTextContent('10KG');
    expect(
      within(second as HTMLElement)
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    ).toEqual(['WH21-A-02', '20KG']);
  });

  it('위치별 재고를 받지 못하면 알리고 품목 합계를 보인다', async () => {
    mount({ placesFail: true });

    const table = await screen.findByRole('table');
    expect(screen.getByText(/위치별 재고를 불러오지 못해/)).toBeInTheDocument();
    const second = within(table).getAllByRole('row')[2] as HTMLElement;
    expect(within(second).getAllByRole('cell')[3]).toHaveTextContent('30KG');
  });

  it('찾기 칸 글자로 품목을 거른다', async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByRole('table');

    await user.type(screen.getByRole('searchbox'), '패킹');

    const rows = within(screen.getByRole('table')).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(2);
    expect(rows[0]?.textContent).toContain('B-200');
    expect(within(screen.getByRole('table')).queryByText('A-100')).toBeNull();
  });

  it('품목을 누르면 LOT · 위치 표로 들어가고, 위치는 별칭 (위치코드)로 보인다', async () => {
    const user = userEvent.setup();
    mount();
    await user.click(await screen.findByRole('button', { name: /B-200 고무 패킹 LOT 보기/ }));

    const place = await screen.findByText('A1.1');
    expect(place.closest('td')?.textContent).toBe('A1.1(WH21-A-01)');
    expect(screen.getByText('WH21-A-02')).toBeTruthy();
  });

  const scan = (user: ReturnType<typeof userEvent.setup>, value: string) =>
    user.type(screen.getByLabelText('LOT 라벨 스캔'), `${value}{Enter}`);

  const sameItem = () => screen.findByRole('region', { name: '이 창고의 같은 품목 LOT' });

  it('LOT 라벨을 스캔하면 보관 위치를 먼저 보이고, 이 창고의 같은 품목 LOT 에 그 줄을 표시한다', async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByRole('table');

    await scan(user, 'LOT-B-2');

    const places = await screen.findByRole('region', { name: '위치' });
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

    const places = await screen.findByRole('region', { name: '위치' });
    expect(within(places).getByText('다른 자재창고')).toBeInTheDocument();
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
    expect(screen.queryByRole('region', { name: '이 창고의 같은 품목 LOT' })).toBeNull();
  });
});
