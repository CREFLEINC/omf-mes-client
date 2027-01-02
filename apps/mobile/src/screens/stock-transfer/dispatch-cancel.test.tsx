import { messages } from '@omf-mes/i18n';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, type ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { runBackStep } from '../../patterns/back-step';
import { useWorkerSession } from '../../patterns/worker-session';
import {
  createStubFetch,
  createTestQueryClient,
  jsonResponse,
  renderWithProviders,
  itemTextsResponse,
} from '../../test/api-harness';
import { sentItemsOf } from './dispatch-cancel';
import { StockTransferScreen } from './screen';
import type { StockTransferLine } from './transfer';

const st = messages.stockTransfer;
const t = st.dispatchCancel;

const store = vi.hoisted(() => new Map<string, string>());

vi.mock('../../patterns/local-store', () => ({
  readLocal: (key: string) => Promise.resolve(store.get(key) ?? null),
  writeLocal: (key: string, value: string) => {
    store.set(key, value);
    return Promise.resolve();
  },
  removeLocal: (key: string) => {
    store.delete(key);
    return Promise.resolve();
  },
}));

vi.mock('../../patterns/device-token', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../patterns/device-token')>()),
  currentDeviceToken: () => `x.${btoa(JSON.stringify({ sub: '9001' })).replaceAll('=', '')}.y`,
}));

const WAREHOUSE_ID = 11;
const TO_WAREHOUSE_ID = 12;
const TRANSFER_NO = 'ST-20261226-0001';
const RECEIVED =
  '수령이 완료된 재고 이동은 취소할 수 없습니다. 재고를 되돌리려면 수령 창고에서 다시 이동 처리해 주세요.';

type Answer = 'lostBeforeSaving' | 'lostAfterSaving' | 'changedByOther' | 'receivedMeanwhile';

interface Options {
  warehouseId?: number | null;
  warehouseTypeCode?: string;
  lotCount?: 1 | 2;
  listFails?: boolean;
  answers?: Answer[];
}

const SignedIn = ({ children }: { children: ReactNode }) => {
  const { worker, signIn } = useWorkerSession();

  useEffect(() => {
    if (worker === null) signIn({ workerNo: '100027', workerName: '홍길동' });
  }, [signIn, worker]);

  return worker === null ? null : children;
};

const mount = (options: Options = {}) => {
  const cancels: Request[] = [];
  const sentQueries: Record<string, string>[] = [];
  const answers = [...(options.answers ?? [])];
  const server = { statusCode: 'REGISTERED', received: false, versionNo: 1, lineRequests: 0 };
  const saved = new Map<string, unknown>();
  const queryClient = createTestQueryClient();
  const pageOf = (items: unknown[]) => ({
    items,
    page: { page: 1, size: 200, total: items.length },
  });
  const transfer = () => ({
    stockTransferId: 700,
    stockTransferNo: TRANSFER_NO,
    transferTypeCode: 'NORMAL',
    fromBusinessUnitId: 1,
    toBusinessUnitId: 1,
    fromWarehouseId: WAREHOUSE_ID,
    toWarehouseId: TO_WAREHOUSE_ID,
    requestedAt: '2026-12-26T01:00:00Z',
    shippedAt: '2026-12-26T01:00:00Z',
    receivedAt: server.received ? '2026-12-26T02:00:00Z' : null,
    statusCode: server.statusCode,
    versionNo: server.versionNo,
    interPlant: false,
  });
  const lines = [
    { stockTransferLineId: 1, lineNo: 1, lotId: 4, shippedQty: 200, fromLocationId: 42 },
    { stockTransferLineId: 2, lineNo: 2, lotId: 5, shippedQty: 50, fromLocationId: 41 },
  ]
    .slice(0, options.lotCount ?? 1)
    .map((line) => ({
      ...line,
      stockTransferId: 700,
      itemId: 31,
      requestedQty: line.shippedQty,
      receivedQty: 0,
      uomId: 9,
      toLocationId: 90,
    }));

  const refuse = (status: number, code: string, message: string) =>
    jsonResponse({ errors: [{ scope: 'screen', code, message }] }, { status });

  const cancel = async (request: Request): Promise<Response> => {
    cancels.push(request.clone());
    const body = (await request.json()) as { versionNo: number };
    const key = request.headers.get('Idempotency-Key') ?? '';
    const answer = answers.shift();

    if (saved.has(key)) return jsonResponse(saved.get(key));
    if (answer === 'lostBeforeSaving') throw new TypeError('Failed to fetch');
    if (answer === 'changedByOther') server.versionNo += 1;
    if (answer === 'receivedMeanwhile') {
      server.received = true;
      server.versionNo += 1;
      throw new TypeError('Failed to fetch');
    }
    if (server.received) return refuse(409, 'STATE_LOCKED', RECEIVED);
    if (server.statusCode === 'CANCELLED') {
      return refuse(409, 'ALREADY_CANCELLED', '이미 취소한 이동입니다.');
    }
    if (body.versionNo !== server.versionNo) {
      return jsonResponse(
        {
          code: 'VERSION_CONFLICT',
          message: '다른 사람이 먼저 바꿨습니다.',
          conflictCause: 'user',
        },
        { status: 409 },
      );
    }

    server.statusCode = 'CANCELLED';
    server.versionNo += 1;
    saved.set(key, transfer());
    if (answer === 'lostAfterSaving') throw new TypeError('Failed to fetch');

    return jsonResponse(transfer());
  };

  const respond = async (request: Request): Promise<Response> => {
    const { pathname, searchParams } = new URL(request.url);
    const lastId = Number(pathname.split('/').at(-1));

    if (pathname === '/logistics/stock-transfers/700:cancel') return cancel(request);
    if (pathname === '/logistics/stock-transfers/700/lines') {
      server.lineRequests += 1;
      return jsonResponse(pageOf(lines));
    }
    if (pathname === '/logistics/stock-transfers') {
      if (!searchParams.has('dispatchCancelableOnly')) return jsonResponse(pageOf([]));
      sentQueries.push(Object.fromEntries(searchParams));
      if (options.listFails === true) return jsonResponse({}, { status: 500 });
      const open = !server.received && server.statusCode === 'REGISTERED';
      const withLines = searchParams.get('withLines') === 'true';
      return jsonResponse(pageOf(open ? [{ ...transfer(), ...(withLines ? { lines } : {}) }] : []));
    }
    if (pathname === '/trace/lots') {
      return jsonResponse(
        pageOf([
          {
            lotId: 4,
            lotNo: searchParams.get('lotNo'),
            itemId: 31,
            uomId: 9,
            lifecycleStatusCode: 'ACTIVE',
          },
        ]),
      );
    }
    if (pathname.startsWith('/trace/lots/')) {
      return jsonResponse({ lot: { lotId: lastId, lotNo: `LOT-${String(lastId)}`, itemId: 31 } });
    }
    if (pathname === '/inventory/balances') {
      return jsonResponse(
        pageOf([
          {
            warehouseId: WAREHOUSE_ID,
            businessUnitId: 1,
            locationId: 42,
            itemId: 31,
            lotId: 4,
            onHandQty: 200,
            uomId: 9,
            inventoryStatusCode: 'AVAILABLE',
          },
        ]),
      );
    }
    if (pathname.startsWith('/mdm/locations/')) {
      return jsonResponse({
        location: {
          locationId: lastId,
          warehouseId: WAREHOUSE_ID,
          locationCode: `L-${String(lastId)}`,
          locationName: null,
          aliasName: lastId === 42 ? 'A1.2' : 'A1.1',
          parentLocationId: null,
          isActive: true,
        },
        editability: {},
      });
    }
    if (pathname === '/mdm/uoms') {
      return jsonResponse(pageOf([{ uomId: 9, uomCode: 'EA', uomName: '개', isActive: true }]));
    }
    if (pathname === '/mdm/item-texts') {
      return itemTextsResponse(request, () => ({ itemCode: 'ABC-123', itemName: '커버' }));
    }
    if (pathname === '/mdm/warehouses') {
      return jsonResponse(
        pageOf([
          {
            warehouseId: WAREHOUSE_ID,
            businessUnitId: 1,
            warehouseCode: 'WH-A',
            warehouseName: '자재창고 A',
            warehouseTypeCode: options.warehouseTypeCode ?? 'MATERIAL',
            isActive: true,
          },
          {
            warehouseId: TO_WAREHOUSE_ID,
            businessUnitId: 1,
            warehouseCode: 'WH-B',
            warehouseName: '자재창고 B',
            warehouseTypeCode: 'MATERIAL',
            isActive: true,
          },
        ]),
      );
    }
    if (pathname === '/mdm/terminals/9001') {
      return jsonResponse({
        terminalId: 9001,
        terminalCode: 'PDA-1',
        warehouseName: options.warehouseId === null ? null : '자재창고 A',
        warehouseId: options.warehouseId === undefined ? WAREHOUSE_ID : options.warehouseId,
      });
    }
    return jsonResponse(pageOf([]));
  };

  renderWithProviders(
    <MemoryRouter>
      <SignedIn>
        <StockTransferScreen />
      </SignedIn>
    </MemoryRouter>,
    { fetch: createStubFetch([{ match: () => true, respond }]), queryClient },
  );

  return { cancels, sentQueries, queryClient, server };
};

type User = ReturnType<typeof userEvent.setup>;

const openList = async (user: User) => {
  await user.click(await screen.findByRole('button', { name: new RegExp(t.legend) }));
};

const openTransfer = async (user: User) => {
  await openList(user);
  await user.click(await screen.findByRole('button', { name: t.chooseOf(TRANSFER_NO) }));
};

const submit = async (user: User) => {
  await waitFor(() => expect(screen.getByRole('button', { name: t.submit })).toBeEnabled());
  await user.click(screen.getByRole('button', { name: t.submit }));
  const dialog = await screen.findByRole('dialog');
  await user.click(within(dialog).getByRole('button', { name: t.submit }));
};

const chooseReason = (user: User, reason: keyof typeof t.reasons) =>
  user.click(screen.getByRole('button', { name: t.reasons[reason] }));

const keysOf = (requests: Request[]) => requests.map((each) => each.headers.get('Idempotency-Key'));
const bodiesOf = (requests: Request[]) => Promise.all(requests.map((each) => each.json()));

beforeEach(() => {
  store.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('재고 이동 반출 취소', () => {
  it.each(['MATERIAL', 'PRODUCTION'])(
    '이 창고에서 보냈고 취소할 수 있는 이동만 묻는다 (%s)',
    async (warehouseTypeCode) => {
      const user = userEvent.setup();
      const { sentQueries } = mount({ warehouseTypeCode });
      await openList(user);

      const row = (await screen.findByRole('button', { name: t.chooseOf(TRANSFER_NO) })).closest(
        'li',
      ) as HTMLElement;
      expect(sentQueries[0]).toMatchObject({
        dispatchCancelableOnly: 'true',
        fromWarehouseId: String(WAREHOUSE_ID),
      });
      expect(await within(row).findByText('ABC-123')).toBeInTheDocument();
      expect(await within(row).findByText(/WH-B 창고로 보냄/)).toBeInTheDocument();
    },
  );

  it('창고가 지정되지 않은 기기는 목록을 묻지 않고 이유를 보인다', async () => {
    const user = userEvent.setup();
    const { sentQueries } = mount({ warehouseId: null });
    await openList(user);

    expect(await screen.findByText(t.noWarehouse)).toBeInTheDocument();
    expect(sentQueries).toHaveLength(0);
  });

  it('목록을 읽지 못하면 취소할 이동이 없다고 하지 않는다', async () => {
    const user = userEvent.setup();
    mount({ listFails: true });
    await openList(user);

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText(t.none)).toBeNull();
  });

  it('보낼 자재를 스캔한 뒤에는 취소로 넘어가는 버튼을 두지 않는다', async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByRole('button', { name: new RegExp(t.legend) });
    await user.type(screen.getByLabelText(new RegExp(st.scan.label)), 'LOT-4{Enter}');

    expect(
      await screen.findByRole('button', { name: `${st.submitShip} ${st.submitCount(1)}` }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: new RegExp(t.legend) })).toBeNull();
  });

  it('보낸 LOT 과 위치, 수량을 목록 조회 한 번으로 받아 보인다', async () => {
    const user = userEvent.setup();
    const { sentQueries, server } = mount({ lotCount: 2 });
    await openTransfer(user);

    const table = await screen.findByRole('table');
    await within(table).findByText('A1.2');
    const cells = within(table)
      .getAllByRole('row')
      .slice(1)
      .map((row) => row.textContent);
    expect(cells).toEqual(['ABC-123커버', '1LOT-5A1.150EA', '2LOT-4A1.2200EA']);
    expect(screen.getByText(t.facts.to).parentElement).toHaveTextContent(/WH.B 자재창고 B/);
    expect(sentQueries.every((query) => query.withLines === 'true')).toBe(true);
    expect(server.lineRequests).toBe(0);
  });

  it('사유를 고르고 확인해야 사번과 버전을 실어 보내고, 끝나면 재고 이동으로 돌아간다', async () => {
    const user = userEvent.setup();
    const { cancels, queryClient } = mount();
    queryClient.setQueryData(['picking-lot-stock', 4, WAREHOUSE_ID, 42], []);
    await openTransfer(user);

    expect(screen.getByRole('button', { name: t.submit })).toBeDisabled();
    expect(screen.getByText(t.needReason)).toBeInTheDocument();
    await chooseReason(user, 'warehouse');
    await user.click(screen.getByRole('button', { name: t.submit }));
    const dialog = await screen.findByRole('dialog');
    expect(cancels).toHaveLength(0);
    expect(dialog).toHaveTextContent(t.effects.stock);
    expect(dialog).not.toHaveTextContent(t.effects.whole);
    await user.click(within(dialog).getByRole('button', { name: t.submit }));

    expect(await screen.findByText(t.done)).toBeInTheDocument();
    expect(cancels).toHaveLength(1);
    expect(cancels[0]?.headers.get('X-Worker-No')).toBe('100027');
    expect(await bodiesOf(cancels)).toEqual([{ versionNo: 1, cancelReason: t.reasons.warehouse }]);
    expect(queryClient.getQueryData(['picking-lot-stock', 4, WAREHOUSE_ID, 42])).toBeUndefined();

    await user.click(screen.getByRole('button', { name: t.sendAgain }));
    expect(await screen.findByLabelText(new RegExp(st.scan.label))).toBeInTheDocument();
  });

  it('LOT 이 여럿이면 함께 취소된다고 알리고, 끝난 뒤 목록에서 빠진다', async () => {
    const user = userEvent.setup();
    mount({ lotCount: 2 });
    await openTransfer(user);
    await chooseReason(user, 'lot');
    await user.click(screen.getByRole('button', { name: t.submit }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent(t.effects.whole);
    await user.click(within(dialog).getByRole('button', { name: t.submit }));

    await user.click(await screen.findByRole('button', { name: t.toList }));
    expect(await screen.findByText(t.none)).toBeInTheDocument();
  });

  it('직접 입력한 사유는 앞뒤 빈칸을 빼고 보내고, 빈칸만으로는 보내지 못한다', async () => {
    const user = userEvent.setup();
    const { cancels } = mount();
    await openTransfer(user);
    await chooseReason(user, 'other');
    await user.type(screen.getByLabelText(t.reasonLabel), '  ');
    expect(screen.getByRole('button', { name: t.submit })).toBeDisabled();
    await user.type(screen.getByLabelText(t.reasonLabel), '대차 착오 ');
    await submit(user);

    await screen.findByText(t.done);
    expect(await bodiesOf(cancels)).toEqual([{ versionNo: 1, cancelReason: '대차 착오' }]);
  });

  it.each(['lostBeforeSaving', 'lostAfterSaving'] as const)(
    '답을 못 받으면 취소됐다고 하지 않고, 다시 누르면 같은 요청을 보낸다 (%s)',
    async (answer) => {
      const user = userEvent.setup();
      const { cancels, server, queryClient } = mount({ answers: [answer] });
      await openTransfer(user);
      await chooseReason(user, 'qty');
      await submit(user);

      await waitFor(() => expect(document.body).toHaveTextContent(t.unknown));
      await waitFor(() => expect(queryClient.isFetching()).toBe(0));
      expect(screen.queryByText(t.done)).toBeNull();
      expect(screen.queryByText(t.gone)).toBeNull();
      expect(screen.getByRole('button', { name: t.reasons.lot })).toBeDisabled();
      expect([...store.keys()].some((key) => key.includes('outbox'))).toBe(false);
      await submit(user);

      await screen.findByText(t.done);
      expect(server.versionNo).toBe(2);
      expect(cancels).toHaveLength(2);
      expect(new Set(keysOf(cancels)).size).toBe(1);
      const [first, second] = await bodiesOf(cancels);
      expect(second).toEqual(first);
    },
  );

  it('답을 못 받은 사이 받는 창고가 받았으면, 다시 누를 때 그 이유를 보이고 잠근다', async () => {
    const user = userEvent.setup();
    mount({ answers: ['receivedMeanwhile'] });
    await openTransfer(user);
    await chooseReason(user, 'qty');
    await submit(user);
    await waitFor(() => expect(document.body).toHaveTextContent(t.unknown));
    await submit(user);

    await waitFor(() => expect(document.body).toHaveTextContent(RECEIVED));
    expect(screen.getByText(t.failedTitle)).toBeInTheDocument();
    expect(screen.queryByText(t.done)).toBeNull();
    expect(screen.getByRole('button', { name: t.submit })).toBeDisabled();
  });

  it('그사이 이동이 바뀌었으면 새 버전과 새 키로 다시 보낼 수 있다', async () => {
    const user = userEvent.setup();
    const { cancels } = mount({ answers: ['changedByOther'] });
    await openTransfer(user);
    await chooseReason(user, 'qty');
    await submit(user);

    expect(await screen.findByText(t.failedTitle)).toBeInTheDocument();
    await submit(user);

    await screen.findByText(t.done);
    const [first, second] = keysOf(cancels);
    expect(second).not.toBe(first);
    expect((await bodiesOf(cancels))[1]).toMatchObject({ versionNo: 2 });
  });

  it('보고 있는 사이 받는 창고가 받으면 취소를 잠그고 알린다', async () => {
    const user = userEvent.setup();
    const { server, queryClient } = mount();
    await openTransfer(user);
    await chooseReason(user, 'qty');
    server.received = true;
    await act(() => queryClient.invalidateQueries({ queryKey: ['stock-transfer-cancellable'] }));

    expect(await screen.findByText(t.gone)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.submit })).toBeDisabled();
    expect(screen.getByRole('button', { name: t.reasons.lot })).toBeDisabled();
  });

  it('연결이 끊기면 보낼 수 없고 이유를 보인다', async () => {
    const user = userEvent.setup();
    mount();
    await openTransfer(user);
    await chooseReason(user, 'qty');
    expect(screen.getByRole('button', { name: t.submit })).toBeEnabled();

    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });

    expect(screen.getByRole('button', { name: t.submit })).toBeDisabled();
    expect(screen.getByText(t.needConnection)).toBeInTheDocument();
  });

  it('뒤로 가면 상세, 목록, 재고 이동 순서로 돌아온다', async () => {
    const user = userEvent.setup();
    mount();
    await openTransfer(user);

    act(() => {
      runBackStep();
    });
    expect(await screen.findByRole('heading', { name: new RegExp(t.legend) })).toBeInTheDocument();

    act(() => {
      runBackStep();
    });
    expect(await screen.findByLabelText(new RegExp(st.scan.label))).toBeInTheDocument();
  });
});

describe('sentItemsOf', () => {
  it('품목별로 묶고 위치, LOT 순서로 놓는다', () => {
    const line = (over: Partial<StockTransferLine>): StockTransferLine =>
      ({ itemId: 1, uomId: 9, shippedQty: 10, ...over }) as StockTransferLine;

    const items = sentItemsOf(
      [
        line({ stockTransferLineId: 1, lotId: 3, fromLocationId: 2 }),
        line({ stockTransferLineId: 2, lotId: 9, fromLocationId: 1, itemId: 2 }),
        line({ stockTransferLineId: 3, lotId: 2, fromLocationId: 2 }),
        line({ stockTransferLineId: 4, lotId: 8, fromLocationId: 1 }),
      ],
      (lotId) => `LOT-${String(lotId)}`,
      (locationId) => `A${String(locationId)}`,
    );

    expect(items.map((item) => [item.itemId, item.lots.map((lot) => lot.lotNo)])).toEqual([
      [1, ['LOT-8', 'LOT-2', 'LOT-3']],
      [2, ['LOT-9']],
    ]);
  });
});
