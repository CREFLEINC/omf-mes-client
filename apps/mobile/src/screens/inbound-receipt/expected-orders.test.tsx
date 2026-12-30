import { messages } from '@omf-mes/i18n';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, type ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { runBackStep } from '../../patterns/back-step';
import { plantToday } from '../../patterns/plant-time';
import { useWorkerSession } from '../../patterns/worker-session';
import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import type { ExpectedOrder, RemainingItems } from './expected';
import { InboundReceiptScreen } from './screen';

const t = messages.inboundReceipt;
const e = t.expected;

const claims = vi.hoisted(() => ({ plantId: 8301 as number | null }));

vi.mock('../../patterns/plant', () => ({
  currentPlantId: () => claims.plantId,
  readPlantId: () => Promise.resolve(null),
  rememberPlant: () => Promise.resolve(),
  forgetPlant: () => Promise.resolve(),
}));

const order = (id: number, over: Partial<ExpectedOrder> = {}): ExpectedOrder =>
  ({
    purchaseOrderId: id,
    purchaseOrderNo: `SYN-PO-${String(id)}`,
    supplierId: 8201,
    supplierName: '합성 공급사 가',
    expectedReceiptDate: plantToday(),
    openLineCount: 2,
    remainingQtyTotal: 1500,
    uomCode: 'EA',
    ...over,
  }) as ExpectedOrder;

type StubLine = RemainingItems['items'][number] & {
  purchaseOrderId: number;
  erpStorageLocationCode: string;
};

const NAMES: Record<number, { itemCode: string; itemName: string }> = {
  8601: { itemCode: 'SYN-ITEM-01', itemName: '합성 품목 가' },
  8602: { itemCode: 'SYN-ITEM-02', itemName: '합성 품목 나' },
};

const lineOf = (itemId: number, remainingQty: number, purchaseOrderId = 1): StubLine => ({
  purchaseOrderId,
  itemCode: '',
  itemName: '',
  ...NAMES[itemId],
  itemId,
  uomId: 1,
  uomCode: 'EA',
  remainingQty,
  shortageQty: 0,
  shortageDate: null,
  erpStorageLocationCode: 'WH-A',
});

const remainingOf = (lines: readonly StubLine[]): RemainingItems => ({
  items: [...new Set(lines.map((line) => line.itemId))].flatMap((itemId) => {
    const own = lines.filter((line) => line.itemId === itemId);
    const [first] = own;

    return first === undefined
      ? []
      : [{ ...first, remainingQty: own.reduce((sum, line) => sum + line.remainingQty, 0) }];
  }),
  purchaseOrders: [...new Set(lines.map((line) => line.purchaseOrderId))].map(
    (purchaseOrderId) => ({
      purchaseOrderId,
      remainingItemCount: lines.filter((line) => line.purchaseOrderId === purchaseOrderId).length,
    }),
  ),
  erpStorageLocationCodes: [...new Set(lines.map((line) => line.erpStorageLocationCode))],
});

interface Options {
  today?: ExpectedOrder[];
  overdue?: ExpectedOrder[];
  overduePages?: ExpectedOrder[][];
  lines?: StubLine[];
  wholeHeld?: Promise<void>;
}

const mount = (options: Options = {}) => {
  const asked: URLSearchParams[] = [];
  const received: unknown[] = [];
  const askedItems: URLSearchParams[] = [];
  const state = { failing: false, failingItems: false };
  const path = (request: Request) => new URL(request.url).pathname;
  const overduePages = options.overduePages ?? [options.overdue ?? []];
  const lines = options.lines ?? [lineOf(8601, 600)];

  const fetch = createStubFetch([
    {
      match: (request) => path(request) === '/logistics/purchase-orders',
      respond: (request) => {
        const query = new URL(request.url).searchParams;
        asked.push(query);
        if (state.failing) return jsonResponse({ message: '' }, { status: 500 });
        const pages = query.get('overdueOnly') === 'true' ? overduePages : [options.today ?? []];
        const page = Number(query.get('page'));

        return jsonResponse({
          items: pages[page - 1] ?? [],
          page: { page, size: 100, total: pages.flat().length },
        });
      },
    },
    {
      match: (request) => path(request) === '/logistics/purchase-order-lines:remaining-items',
      respond: async (request) => {
        const query = new URL(request.url).searchParams;
        const orderId = query.get('purchaseOrderId');
        askedItems.push(query);
        if (orderId === null) await options.wholeHeld;
        if (state.failingItems) return jsonResponse({ message: '' }, { status: 500 });

        return jsonResponse(
          remainingOf(
            lines.filter((line) => orderId === null || String(line.purchaseOrderId) === orderId),
          ),
        );
      },
    },
    {
      match: (request) => path(request) === '/logistics/inbound-lots:receive',
      respond: async (request) => {
        received.push(await request.clone().json());

        return jsonResponse(
          {
            errors: [
              {
                scope: 'field',
                field: 'lots.0',
                code: 'STATE_LOCKED',
                message: '폐기된 LOT 입니다.',
              },
            ],
            rejectedLots: [
              {
                index: 0,
                lotId: 8800,
                lotNo: 'SYN-CAP|1000|261111|SYN01|0001',
                reasonCode: 'VOIDED',
              },
            ],
          },
          { status: 409 },
        );
      },
    },
    {
      match: (request) => path(request) === '/logistics/inbound-lots',
      respond: () => jsonResponse({ items: [], page: { page: 1, size: 100, total: 0 } }),
    },
  ]);

  const SignedIn = ({ children }: { children: ReactNode }) => {
    const { worker, signIn } = useWorkerSession();

    useEffect(() => {
      if (worker === null) signIn({ workerNo: '900028', workerName: '합성 작업자' });
    }, [signIn, worker]);

    return worker === null ? null : children;
  };

  renderWithProviders(
    <MemoryRouter>
      <SignedIn>
        <InboundReceiptScreen />
      </SignedIn>
    </MemoryRouter>,
    { fetch },
  );

  return { asked, askedItems, received, state };
};

const openExpected = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
  await user.click(await screen.findByRole('button', { name: e.title }));
};

const scan = async (code: string): Promise<void> => {
  const field = (await screen.findByLabelText(t.scan.label)) as HTMLInputElement;

  field.focus();
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, code);
  field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' }));
};

beforeEach(() => {
  claims.plantId = 8301;
});

const NA = '합성 공급사 나';

describe('입하 화면의 입하 예정', () => {
  it('열기 전에는 조회하지 않고, 열면 이 기기 공장의 발주를 공급사별 한 행으로 보인다', async () => {
    const user = userEvent.setup();
    const { asked } = mount({
      today: [
        order(1),
        order(2, { remainingQtyTotal: 500 }),
        order(3, { supplierId: 8202, supplierName: NA, remainingQtyTotal: null, uomCode: null }),
      ],
      overdue: [order(4, { expectedReceiptDate: '2026-01-05' })],
    });

    await screen.findByText(t.tally.empty);
    expect(asked).toHaveLength(0);
    await openExpected(user);

    const today = within(await screen.findByRole('region', { name: e.today }));
    expect(today.getAllByRole('button')).toHaveLength(2);
    expect(today.getByRole('row', { name: /합성 공급사 가/u })).toHaveTextContent('2,000EA');
    expect(today.getByRole('row', { name: /합성 공급사 나/u })).toHaveTextContent(e.mixedUom);
    expect(today.queryByText(/SYN-PO/u)).toBeNull();
    const overdue = within(screen.getByRole('region', { name: e.overdue }));
    expect(overdue.getByRole('row', { name: /합성 공급사 가/u })).toHaveTextContent('26-01-05');

    const day = plantToday();
    expect(asked.map((query) => Object.fromEntries(query))).toEqual([
      expect.objectContaining({
        plantId: '8301',
        openOnly: 'true',
        expectedReceiptDateFrom: day,
        expectedReceiptDateTo: day,
      }),
      expect.objectContaining({ plantId: '8301', overdueOnly: 'true' }),
    ]);
  });

  it('발주가 둘 이상이면 건수만 보이고, 누르면 납기가 빠른 순서로 펼쳐진다', async () => {
    const user = userEvent.setup();
    mount({
      overdue: [
        order(1, { expectedReceiptDate: '2026-12-05' }),
        order(2, { expectedReceiptDate: '2026-11-20' }),
        order(3, { expectedReceiptDate: '2026-12-01' }),
      ],
      lines: [lineOf(8601, 600)],
    });
    await openExpected(user);
    await user.click(await screen.findByRole('button', { name: e.open('합성 공급사 가') }));

    const card = await screen.findByRole('region', { name: '합성 공급사 가' });
    const toggle = within(card).getByRole('button', {
      name: `${e.head.orders} ${e.orderCount(3)}`,
    });
    expect(card).not.toHaveTextContent('SYN-PO-1');

    await user.click(toggle);
    expect(
      within(card)
        .getAllByRole('row')
        .slice(1)
        .map((row) => [...row.children].map((cell) => cell.textContent)),
    ).toEqual([
      ['1', '26-11-20', 'SYN-PO-2', ''],
      ['2', '26-12-01', 'SYN-PO-3', ''],
      ['3', '26-12-05', 'SYN-PO-1', '1'],
    ]);

    await user.click(toggle);
    expect(card).not.toHaveTextContent('SYN-PO-1');
  });

  it('전체 품목이 아직 안 왔어도 고른 P/O의 품목은 따로 불러와 먼저 보인다', async () => {
    const user = userEvent.setup();
    let release: () => void = () => undefined;
    const { askedItems } = mount({
      today: [order(1), order(2)],
      lines: [lineOf(8601, 600, 1), lineOf(8602, 50, 2)],
      wholeHeld: new Promise<void>((resolve) => {
        release = resolve;
      }),
    });
    await openExpected(user);
    await user.click(await screen.findByRole('button', { name: e.open('합성 공급사 가') }));
    const card = within(await screen.findByRole('region', { name: '합성 공급사 가' }));
    await user.click(card.getByRole('button', { name: `${e.head.orders} ${e.orderCount(2)}` }));
    await user.click(card.getByRole('button', { name: 'SYN-PO-2' }));

    const items = within(screen.getByRole('region', { name: e.items }));
    expect(await items.findByRole('row', { name: /SYN-ITEM-02/u })).toHaveTextContent('50EA');
    expect(items.getAllByRole('row')).toHaveLength(2);
    expect(askedItems.map((query) => query.get('purchaseOrderId'))).toEqual([null, '2']);

    release();
    await user.click(card.getByRole('button', { name: e.allOrders }));
    expect(await items.findByRole('row', { name: /SYN-ITEM-01/u })).toHaveTextContent('600EA');
  });

  it('P/O를 고르면 카드의 납기와 창고도 그 P/O의 것으로 바뀐다', async () => {
    const user = userEvent.setup();
    mount({
      overdue: [
        order(1, { expectedReceiptDate: '2026-11-20' }),
        order(2, { expectedReceiptDate: '2026-12-05' }),
      ],
      lines: [lineOf(8601, 600, 1), { ...lineOf(8602, 50, 2), erpStorageLocationCode: 'WH-B' }],
    });
    await openExpected(user);
    await user.click(await screen.findByRole('button', { name: e.open('합성 공급사 가') }));
    const region = await screen.findByRole('region', { name: '합성 공급사 가' });
    const card = within(region);
    const facts = () =>
      [...region.querySelectorAll('dd')].slice(0, 2).map((value) => value.textContent);
    await card.findByText('WH-A, WH-B');
    expect(facts()).toEqual(['26-11-20 ~26-12-05', 'WH-A, WH-B']);

    await user.click(card.getByRole('button', { name: `${e.head.orders} ${e.orderCount(2)}` }));
    await user.click(card.getByRole('button', { name: 'SYN-PO-2' }));
    await waitFor(() => expect(facts()).toEqual(['26-12-05', 'WH-B']));

    await user.click(card.getByRole('button', { name: e.allOrders }));
    expect(facts()).toEqual(['26-11-20 ~26-12-05', 'WH-A, WH-B']);
  });

  it('P/O가 많으면 번호로 찾는다', async () => {
    const user = userEvent.setup();
    mount({
      today: [1, 2, 3, 4, 5, 16].map((id) => order(id)),
      lines: [lineOf(8601, 600, 16)],
    });
    await openExpected(user);
    await user.click(await screen.findByRole('button', { name: e.open('합성 공급사 가') }));
    const card = within(await screen.findByRole('region', { name: '합성 공급사 가' }));
    await user.click(card.getByRole('button', { name: `${e.head.orders} ${e.orderCount(6)}` }));

    const search = card.getByRole('searchbox', { name: e.orderSearch });
    expect(search).not.toHaveFocus();
    await user.type(search, 'po-16');
    expect(card.getAllByRole('row')).toHaveLength(2);
    expect(card.getByRole('button', { name: 'SYN-PO-16' })).toBeInTheDocument();

    await user.clear(search);
    await user.type(search, '99');
    expect(card.getByText(e.orderNoMatch)).toBeInTheDocument();
  });

  it('P/O를 누르면 그 P/O의 품목만 보이고, 다시 누르면 전체로 돌아간다', async () => {
    const user = userEvent.setup();
    mount({
      today: [order(1), order(2)],
      lines: [lineOf(8601, 600, 1), lineOf(8601, 100, 2), lineOf(8602, 50, 2)],
    });
    await openExpected(user);
    await user.click(await screen.findByRole('button', { name: e.open('합성 공급사 가') }));

    const card = await screen.findByRole('region', { name: '합성 공급사 가' });
    const items = within(await screen.findByRole('region', { name: e.items }));
    const rows = () =>
      items
        .getAllByRole('row')
        .slice(1)
        .map((row) => row.textContent);
    expect(await items.findByRole('row', { name: /SYN-ITEM-01/u })).toHaveTextContent('700EA');

    await user.click(within(card).getByRole('button', { name: new RegExp(e.orderCount(2), 'u') }));
    expect(within(card).getByRole('row', { name: /SYN-PO-2/u })).toHaveTextContent(/SYN-PO-22$/u);

    await user.click(within(card).getByRole('button', { name: 'SYN-PO-1' }));
    await waitFor(() => expect(rows()).toEqual([expect.stringContaining('600EA')]));
    expect(
      within(card).getByRole('button', { name: `${e.head.orders} SYN-PO-1` }),
    ).toBeInTheDocument();

    await user.click(within(card).getByRole('button', { name: 'SYN-PO-1' }));
    expect(rows()).toHaveLength(2);
    expect(within(card).queryByRole('button', { name: e.allOrders })).toBeNull();

    await user.click(within(card).getByRole('button', { name: 'SYN-PO-2' }));
    await user.click(within(card).getByRole('button', { name: `${e.head.orders} SYN-PO-2` }));
    await user.click(within(card).getByRole('button', { name: e.allOrders }));
    expect(rows()).toHaveLength(2);
    expect(
      within(card).getByRole('button', { name: `${e.head.orders} ${e.orderCount(2)}` }),
    ).toBeInTheDocument();
  });

  it('공급사를 누르면 여러 발주의 남은 품목을 합쳐 보이고, 뒤로 가기는 목록, 입하 화면 순서로 돌아간다', async () => {
    const user = userEvent.setup();
    const { askedItems } = mount({
      today: [order(1), order(2)],
      lines: [lineOf(8601, 600), lineOf(8601, 600, 2)],
    });
    await openExpected(user);
    await user.click(await screen.findByRole('button', { name: e.open('합성 공급사 가') }));

    const items = within(await screen.findByRole('region', { name: e.items }));
    const row = await items.findByRole('row', { name: /SYN-ITEM-01/u });
    expect(row).toHaveTextContent('1,200EA');
    expect(row).toHaveTextContent('합성 품목 가');
    expect(askedItems).toHaveLength(1);
    expect(Object.fromEntries(askedItems[0] ?? [])).toMatchObject({
      plantId: '8301',
      supplierId: '8201',
      expectedReceiptDateFrom: plantToday(),
      expectedReceiptDateTo: plantToday(),
    });
    const card = screen.getByRole('region', { name: '합성 공급사 가' });
    expect(card).toHaveTextContent('WH-A');
    expect(card).toHaveTextContent(`${e.head.orders}${e.orderCount(2)}`);

    act(() => {
      runBackStep();
    });
    expect(await screen.findByRole('region', { name: e.today })).toBeInTheDocument();
    act(() => {
      runBackStep();
    });
    expect(await screen.findByRole('button', { name: e.title })).toBeInTheDocument();
  });

  it('필터를 열면 품목코드나 품목명으로 찾고, 닫으면 전체 품목으로 돌아간다', async () => {
    const user = userEvent.setup();
    mount({ today: [order(1)], lines: [lineOf(8601, 1000), lineOf(8602, 500)] });
    await openExpected(user);
    await user.click(await screen.findByRole('button', { name: e.open('합성 공급사 가') }));

    const items = within(await screen.findByRole('region', { name: e.items }));
    expect(await items.findByRole('row', { name: /SYN-ITEM-02/u })).toBeInTheDocument();
    expect(items.queryByRole('searchbox')).toBeNull();
    await user.click(items.getByRole('button', { name: messages.common.itemFilter.toggle }));
    await user.type(
      items.getByRole('searchbox', { name: messages.common.itemFilter.label }),
      'item-01',
    );

    await waitFor(() => expect(items.queryByRole('row', { name: /SYN-ITEM-02/u })).toBeNull());
    expect(items.getByRole('row', { name: /SYN-ITEM-01/u })).toBeInTheDocument();
    expect(items.getByRole('heading')).toHaveTextContent(`${e.items}1`);

    await user.clear(items.getByRole('searchbox'));
    await user.type(items.getByRole('searchbox'), '품목 나');
    expect(await items.findByRole('row', { name: /SYN-ITEM-02/u })).toBeInTheDocument();
    await user.type(items.getByRole('searchbox'), ' 없음');
    expect(await items.findByText(messages.common.itemFilter.noMatch)).toBeInTheDocument();

    await user.click(items.getByRole('button', { name: messages.common.itemFilter.toggle }));
    expect(items.queryByRole('searchbox')).toBeNull();
    expect(items.getAllByRole('row')).toHaveLength(3);
  });

  it('생산에 부족한 품목을 맨 위에 두고 필요일을 붙인다', async () => {
    const user = userEvent.setup();
    mount({
      today: [order(1)],
      lines: [
        lineOf(8601, 1000),
        { ...lineOf(8602, 500), shortageQty: 200, shortageDate: '2026-12-26' },
      ],
    });
    await openExpected(user);
    await user.click(await screen.findByRole('button', { name: e.open('합성 공급사 가') }));

    const items = within(await screen.findByRole('region', { name: e.items }));
    await items.findByRole('row', { name: /SYN-ITEM-02/u });
    const [, first, second] = items.getAllByRole('row');
    expect(first).toHaveTextContent('SYN-ITEM-02');
    expect(first).toHaveTextContent(messages.common.shortage.tag('12-26'));
    expect(second).toHaveTextContent('SYN-ITEM-01');
    expect(second).not.toHaveTextContent(messages.common.shortage.label);
  });

  it('품목 검색 칸에 라벨이 스캔되어도 검색어로 넣지 않고 입하로 등록한다', async () => {
    const user = userEvent.setup();
    const { received } = mount({ today: [order(1)] });
    await openExpected(user);
    await user.click(await screen.findByRole('button', { name: e.open('합성 공급사 가') }));
    await user.click(
      await screen.findByRole('button', { name: messages.common.itemFilter.toggle }),
    );
    const field = screen.getByRole('searchbox') as HTMLInputElement;
    await user.type(field, 'SYN');
    await new Promise((resolve) => {
      setTimeout(resolve, 150);
    });

    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(
        field,
        'SYNSYN-CAP|1000|261111|SYN01|0001',
      );
      field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' }));
    });

    await waitFor(() => expect(received).toHaveLength(1));
    expect(received[0]).toMatchObject({ lots: [{ lotNo: 'SYN-CAP|1000|261111|SYN01|0001' }] });
    expect(await screen.findByRole('group', { name: t.scan.results })).toHaveTextContent(
      t.reject.voided,
    );
  });

  it('지난 입하 예정에서 공급사를 누르면 납기가 지난 품목만 조회한다', async () => {
    const user = userEvent.setup();
    const { askedItems } = mount({
      today: [order(1)],
      overdue: [order(4, { expectedReceiptDate: '2026-01-05' })],
    });
    await openExpected(user);
    const overdue = within(await screen.findByRole('region', { name: e.overdue }));
    await user.click(overdue.getByRole('button', { name: e.open('합성 공급사 가') }));

    expect(await screen.findByRole('row', { name: /SYN-ITEM-01/u })).toBeInTheDocument();
    const query = Object.fromEntries(askedItems[0] ?? []);
    expect(query).toMatchObject({ supplierId: '8201', overdueOnly: 'true' });
    expect(query).not.toHaveProperty('expectedReceiptDateFrom');
  });

  it('품목을 불러오지 못하면 알리고, 다시 불러올 수 있다', async () => {
    const user = userEvent.setup();
    const { state } = mount({
      today: [order(1), order(2)],
      lines: [lineOf(8601, 600), lineOf(8601, 600, 2)],
    });
    state.failingItems = true;
    await openExpected(user);
    await user.click(await screen.findByRole('button', { name: e.open('합성 공급사 가') }));

    const retry = await screen.findByRole('button', { name: t.tally.retry });
    expect(screen.queryByText('SYN-ITEM-01')).toBeNull();
    state.failingItems = false;
    await user.click(retry);
    expect(await screen.findByRole('row', { name: /SYN-ITEM-01/u })).toHaveTextContent('1,200EA');
  });

  it('입하 예정을 보는 중에 라벨을 스캔하면 입하를 등록하고 입하 화면에서 결과를 보인다', async () => {
    const user = userEvent.setup();
    const { received } = mount({ today: [order(1)] });
    await openExpected(user);
    await screen.findByRole('region', { name: e.today });

    await scan('SYN-CAP|1000|261111|SYN01|0001');

    await waitFor(() =>
      expect(screen.getByRole('group', { name: t.scan.results })).toHaveTextContent(
        t.reject.voided,
      ),
    );
    expect(received).toHaveLength(1);
    expect(screen.queryByRole('region', { name: e.today })).toBeNull();
    expect(screen.getByRole('button', { name: e.title })).toBeInTheDocument();
  });

  it('오늘 발주가 없으면 없다고 알리고, 여러 쪽인 지난 발주는 모두 불러와 묶는다', async () => {
    const user = userEvent.setup();
    mount({ overduePages: [[order(3)], [order(4)]] });
    await openExpected(user);

    expect(await screen.findByText(e.noneToday)).toBeInTheDocument();
    expect(screen.getByRole('row', { name: /합성 공급사 가/u })).toHaveTextContent('3,000EA');
  });

  it('불러오지 못하면 없다고 하지 않고, 다시 불러올 수 있다', async () => {
    const user = userEvent.setup();
    const { state } = mount({ today: [order(1)] });
    state.failing = true;
    await openExpected(user);

    const retry = await screen.findByRole('button', { name: t.tally.retry });
    expect(screen.queryByText(e.noneToday)).toBeNull();
    state.failing = false;
    await user.click(retry);
    expect(await screen.findByRole('row', { name: /합성 공급사 가/u })).toBeInTheDocument();
  });

  it('기기의 공장을 모르면 입하 예정 버튼을 보이지 않는다', async () => {
    claims.plantId = null;
    mount();

    expect(await screen.findByText(t.noPlant)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: e.title })).toBeNull();
  });
});
