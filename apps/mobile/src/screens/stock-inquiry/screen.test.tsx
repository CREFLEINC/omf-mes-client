import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../../test/api-harness';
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

interface Options {
  noWarehouse?: boolean;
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
        items: lotNo === 'LOT-B-2' ? [{ lotId: 902, lotNo: 'LOT-B-2', itemId: 2 }] : [],
        page: page(1),
      });
    },
  },
  {
    match: (req) => new URL(req.url).pathname === '/inventory/balances',
    respond: (req) => {
      const params = new URL(req.url).searchParams;
      options.asked?.push(params.toString());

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

    const search = screen.getByRole('searchbox', { name: '품목코드, 품목명, LOT 라벨' });

    expect(search).toHaveAttribute('placeholder', '품목코드, 품목명, LOT 라벨');
    expect(search.closest('.line-field')).not.toBeNull();
    expect(screen.queryByText('자재창고')).toBeNull();
  });

  it('받기 전 이동 중 수량을 현재고 옆 칸에 따로 보이고 없으면 비운다', async () => {
    mount();

    const table = await screen.findByRole('table');
    const headers = within(table)
      .getAllByRole('columnheader')
      .map((cell) => cell.textContent);
    expect(headers).toEqual(['No', '품목', '현재고', '이동 중']);
    const [first, second] = within(table).getAllByRole('row').slice(1);
    expect(within(first as HTMLElement).getAllByRole('cell')[3]).toHaveTextContent('—');
    expect(within(second as HTMLElement).getAllByRole('cell')[2]).toHaveTextContent('30');
    expect(within(second as HTMLElement).getAllByRole('cell')[3]).toHaveTextContent('60');
  });

  it('찾기 칸 글자로 품목을 거른다', async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByRole('table');

    await user.type(screen.getByRole('searchbox'), '패킹');

    const rows = within(screen.getByRole('table')).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.textContent).toContain('B-200');
  });

  it('품목을 누르면 LOT · 위치 표로 들어가고, 위치는 별칭 (위치코드)로 보인다', async () => {
    const user = userEvent.setup();
    mount();
    await user.click(await screen.findByRole('button', { name: /B-200 고무 패킹 LOT 보기/ }));

    const place = await screen.findByText('A1.1');
    expect(place.closest('td')?.textContent).toBe('A1.1(WH21-A-01)');
    expect(screen.getByText('WH21-A-02')).toBeTruthy();
  });

  it('LOT 라벨을 찍으면 그 품목의 LOT 표를 열고 찍은 줄을 표시한다', async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByRole('table');

    await user.type(screen.getByRole('searchbox'), 'LOT-B-2{Enter}');

    const place = await screen.findByText('WH21-A-02');
    expect(place.closest('tr')?.getAttribute('data-current')).toBe('true');
  });

  it('창고가 지정되지 않은 단말은 재고를 묻지 않고 알린다', async () => {
    const asked: string[] = [];
    mount({ noWarehouse: true, asked });

    expect(await screen.findByText(/창고가 지정되지 않은 기기입니다/)).toBeTruthy();
    expect(asked).toHaveLength(0);
  });
});
