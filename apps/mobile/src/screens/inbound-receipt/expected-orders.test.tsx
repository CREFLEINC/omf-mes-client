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
import { itemRoutes } from '../../test/master-routes';
import type { ExpectedOrder } from './expected';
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

const lineOf = (lineNo: number, itemId: number, orderedQty: number, receivedQty: number) => ({
  lineNo,
  itemId,
  uomId: 1,
  orderedQty,
  receivedQty,
  cancelledAt: null,
  erpStorageLocationCode: 'WH-A',
});

interface Options {
  today?: ExpectedOrder[];
  overdue?: ExpectedOrder[];
  overduePages?: ExpectedOrder[][];
}

const mount = (options: Options = {}) => {
  const asked: URLSearchParams[] = [];
  const received: unknown[] = [];
  const state = { failing: false };
  const path = (request: Request) => new URL(request.url).pathname;
  const overduePages = options.overduePages ?? [options.overdue ?? []];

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
          page: { page, size: 50, total: pages.flat().length },
        });
      },
    },
    {
      match: (request) => /^\/logistics\/purchase-orders\/\d+$/u.test(path(request)),
      respond: () =>
        jsonResponse({
          purchaseOrder: order(1),
          lines: [lineOf(1, 8601, 1000, 400), lineOf(2, 8602, 500, 500)],
        }),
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
    {
      match: (request) => path(request) === '/mdm/uoms',
      respond: () => jsonResponse({ items: [{ uomId: 1, uomCode: 'EA' }] }),
    },
    ...itemRoutes([
      { itemId: 8601, itemCode: 'SYN-ITEM-01', itemName: '합성 품목 가', fifoPolicyCode: 'FIFO' },
      { itemId: 8602, itemCode: 'SYN-ITEM-02', itemName: '합성 품목 나', fifoPolicyCode: 'FIFO' },
    ]),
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

  return { asked, received, state };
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

describe('입하 화면의 입하 예정 발주', () => {
  it('열기 전에는 조회하지 않고, 열면 이 기기 공장의 오늘 발주와 납기 지연 발주를 나눠 보인다', async () => {
    const user = userEvent.setup();
    const { asked } = mount({
      today: [order(1), order(2, { remainingQtyTotal: null, uomCode: null })],
      overdue: [order(3, { expectedReceiptDate: '2026-01-05' })],
    });

    await screen.findByText(t.tally.empty);
    expect(asked).toHaveLength(0);
    await openExpected(user);

    const today = within(await screen.findByRole('region', { name: e.today }));
    expect(today.getByRole('row', { name: /SYN-PO-1/u })).toHaveTextContent('1,500EA');
    expect(today.getByRole('row', { name: /SYN-PO-2/u })).toHaveTextContent(e.mixedUom);
    const overdue = within(screen.getByRole('region', { name: e.overdue }));
    expect(overdue.getByRole('row', { name: /SYN-PO-3/u })).toHaveTextContent('26-01-05');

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

  it('발주를 누르면 남은 품목만 보이고, 뒤로 가기는 발주 목록, 입하 화면 순서로 돌아간다', async () => {
    const user = userEvent.setup();
    mount({ today: [order(1)] });
    await openExpected(user);
    await user.click(
      await screen.findByRole('button', { name: e.open('합성 공급사 가', 'SYN-PO-1') }),
    );

    const items = within(await screen.findByRole('region', { name: e.items }));
    expect(await items.findByRole('row', { name: /SYN-ITEM-01/u })).toHaveTextContent('600EA');
    expect(items.queryByText('SYN-ITEM-02')).toBeNull();
    expect(screen.getByRole('group')).toHaveTextContent('WH-A');

    act(() => {
      runBackStep();
    });
    expect(await screen.findByRole('region', { name: e.today })).toBeInTheDocument();
    act(() => {
      runBackStep();
    });
    expect(await screen.findByRole('button', { name: e.title })).toBeInTheDocument();
  });

  it('발주 목록을 보는 중에 라벨을 스캔하면 입하를 등록하고 입하 화면에서 결과를 보인다', async () => {
    const user = userEvent.setup();
    const { received } = mount({ today: [order(1)] });
    await openExpected(user);
    await screen.findByRole('region', { name: e.today });

    await scan('SYN-CAP|1000|261111|SYN01|0001');

    await waitFor(() =>
      expect(screen.getByRole('status', { name: t.scan.results })).toHaveTextContent(
        t.reject.voided,
      ),
    );
    expect(received).toHaveLength(1);
    expect(screen.queryByRole('region', { name: e.today })).toBeNull();
    expect(screen.getByRole('button', { name: e.title })).toBeInTheDocument();
  });

  it('오늘 발주가 없으면 없다고 알리고, 납기 지연 발주는 나눠서 이어 불러온다', async () => {
    const user = userEvent.setup();
    mount({ overduePages: [[order(3)], [order(4)]] });
    await openExpected(user);

    expect(await screen.findByText(e.noneToday)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: e.more(1, 2) }));
    expect(await screen.findByText('SYN-PO-4')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /더 보기/u })).toBeNull();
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
    expect(await screen.findByText('SYN-PO-1')).toBeInTheDocument();
  });

  it('기기의 공장을 모르면 입하 예정 버튼을 보이지 않는다', async () => {
    claims.plantId = null;
    mount();

    expect(await screen.findByText(t.noPlant)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: e.title })).toBeNull();
  });
});
