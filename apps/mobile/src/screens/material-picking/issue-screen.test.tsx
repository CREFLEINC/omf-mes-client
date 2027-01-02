import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { messages } from '@omf-mes/i18n';
import { useEffect, useRef, type ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { scanLikeDevice } from '../../test/scanner-keys';
import { runBackStep } from '../../patterns/back-step';
import { useWorkerSession } from '../../patterns/worker-session';
import { LIST_REFRESH_MS } from '../../patterns/list-refresh';
import { useOutbox } from '../../patterns/outbox';
import { MaterialIssueScreen } from './issue-screen';
import { ISSUED_KEY } from './issued-record';
import { toPickDraft } from './picking';
import { PICKING_REFRESH_MS } from './queries';

const t = messages.materialPicking;
const BOX = '0001234500000012002607310001230007';
const WORKER_NO = '100027';

const store = vi.hoisted(() => new Map<string, string>());
const disk = vi.hoisted(() => ({ full: false, failKey: '' }));

vi.mock('../../patterns/local-store', () => ({
  readLocal: (key: string) => Promise.resolve(store.get(key) ?? null),
  writeLocal: (key: string, value: string) => {
    if (disk.full || key === disk.failKey) return Promise.reject(new Error('full'));
    store.set(key, value);
    return Promise.resolve();
  },
  removeLocal: (key: string) => {
    store.delete(key);
    return Promise.resolve();
  },
}));

vi.mock('../../patterns/device-token', async (original) => ({
  ...(await original<typeof import('../../patterns/device-token')>()),
  currentDeviceToken: () => `x.${btoa(JSON.stringify({ sub: 7 }))}.x`,
}));

const scansOf = (terminalId: number, lotIds: number[], pickingCartIds: number[] = []) => ({
  terminalId,
  workerNo: WORKER_NO,
  lots: lotIds.map((lotId) => ({ pickingLineId: 41, lotId })),
  pickingCartIds,
});

const bag = (n: number, overrides: Record<string, unknown> = {}) => ({
  lotId: 100 + n,
  lotNo: `${BOX}-S${String(n)}`,
  qty: 25,
  issuedQty: 0,
  splitFromLot: { lotId: 4, lotNo: BOX },
  locationId: 21,
  locationCode: 'A-01-03',
  locationAliasName: null,
  ...overrides,
});

const line = (bags: ReturnType<typeof bag>[], overrides: Record<string, unknown> = {}) => ({
  pickingLineId: 41,
  pickingOrderId: 7,
  lineNo: 1,
  itemId: 31,
  lotId: 4,
  locationId: 21,
  plannedQty: 75,
  pickedQty: 75,
  uomId: 9,
  uomCode: 'EA',
  statusCode: 'ASSIGNED',
  held: false,
  itemCode: 'ABC-123',
  itemName: '하우징 커버 A',
  lotNo: BOX,
  pickedLots: bags,
  lotRemainingQty: 925,
  ...overrides,
});

const orderOf = (pickingOrderId: number, warehouseCode: string, waitingLotCount: number) => ({
  pickingOrderId,
  pickingOrderNo: `PK-${String(pickingOrderId)}`,
  pickingTypeCode: 'MATERIAL',
  sourceDocumentTypeCode: 'MATERIAL_ISSUE_REQUEST',
  sourceDocumentId: 3,
  warehouseId: 11,
  statusCode: 'REGISTERED',
  toWarehouse: { warehouseId: 12, warehouseCode, warehouseName: warehouseCode },
  planDate: '2026-12-31',
  itemCount: 12,
  waitingLotCount,
});

const scanTotal = (): string => {
  const rows = [...document.querySelectorAll<HTMLElement>('.pick-table--issue tr[data-done]')];
  const counts = rows.map((each) => {
    const found = /(\d+)\/(\d+)/.exec(each.lastElementChild?.textContent ?? '');
    return found === null
      ? [Number(each.dataset.done === 'true'), 1]
      : [Number(found[1]), Number(found[2])];
  });
  const sumOf = (at: number) => counts.reduce((sum, count) => sum + (count[at] ?? 0), 0);

  return `${String(sumOf(0))}/${String(sumOf(1))}`;
};

type Behaviour = 'ok' | 'offline' | 'rejected';

interface Options {
  lines?: ReturnType<typeof line>[];
  found?: Record<string, number[]>;
  issue?: Behaviour;
  lookup?: 'ok' | 'offline';
  issueLines?: unknown[];
  issueTypes?: string[];
  status?: string;
  issueErrors?: unknown[];
  cart?: { statusCode: string; pickingOrderId: number };
  othersFinish?: boolean;
  takenCartId?: number;
  items?: { itemId: number; remainingQty: number }[];
  queuedPick?: boolean;
  issueScans?: ReturnType<typeof scansOf>[];
}

const SignedIn = ({ children }: { children: ReactNode }) => {
  const { worker, signIn } = useWorkerSession();
  useEffect(() => {
    if (worker === null) signIn({ workerNo: WORKER_NO, workerName: '홍길동' });
  }, [signIn, worker]);
  return worker === null ? null : children;
};

const QueuedPick = () => {
  const { enqueue, loaded } = useOutbox();
  const done = useRef(false);
  useEffect(() => {
    if (!loaded || done.current) return;
    done.current = true;
    const picked = line([]) as unknown as Parameters<typeof toPickDraft>[1];
    const of = orderOf(7, 'WH21', 3) as unknown as Parameters<typeof toPickDraft>[0];
    void enqueue(toPickDraft(of, picked, '5', 'b', new Date(), WORKER_NO, 75));
  }, [enqueue, loaded]);
  return null;
};

const mount = (options: Options = {}) => {
  const server = {
    issue: options.issue ?? ('ok' as Behaviour),
    lines: options.lines ?? [line([bag(1), bag(2), bag(3)])],
    status: options.status ?? 'REGISTERED',
    detailFails: false,
    issueScans: options.issueScans,
  };
  const issues: Request[] = [];
  const cartIssues: Request[] = [];
  const unpicks: Request[] = [];
  const lists: URLSearchParams[] = [];
  const shared: unknown[] = [];
  const pageOf = (items: unknown[]) => ({
    items,
    page: { page: 1, size: 100, total: items.length },
  });
  const openCount = () =>
    server.lines.flatMap((each) => each.pickedLots).filter((lot) => lot.qty > lot.issuedQty).length;
  const issuedItemCount = () =>
    server.lines.filter((each) => each.pickedLots.every((lot) => lot.qty <= lot.issuedQty)).length;
  const orders = () => [
    { ...orderOf(7, 'WH21', openCount()), issuedItemCount: issuedItemCount() },
    orderOf(8, 'WH22', 2),
  ];

  const respond = async (req: Request): Promise<Response> => {
    const { pathname, searchParams } = new URL(req.url);

    if (pathname === '/mdm/uoms') {
      return jsonResponse(pageOf([{ uomId: 9, uomCode: 'EA', uomName: '개', isActive: true }]));
    }

    if (pathname === '/logistics/picking-orders') {
      lists.push(searchParams);
      const lotNo = searchParams.get('waitingLotNo');
      if (lotNo === null) return jsonResponse(pageOf(orders()));
      if (options.lookup === 'offline') throw new TypeError('Failed to fetch');
      const ids =
        options.found?.[lotNo] ??
        (server.lines.some((each) => each.pickedLots.some((lot) => lot.lotNo === lotNo))
          ? [7]
          : []);
      return jsonResponse(pageOf(orders().filter((each) => ids.includes(each.pickingOrderId))));
    }
    if (/^\/logistics\/picking-orders\/\d+$/.test(pathname)) {
      if (server.detailFails) throw new TypeError('Failed to fetch');
      const id = Number(pathname.split('/').at(-1));
      return jsonResponse({
        pickingOrder: {
          ...orderOf(id, id === 7 ? 'WH21' : 'WH22', 0),
          statusCode: server.status,
          issuedItemCount: id === 7 ? issuedItemCount() : undefined,
        },
        lines: server.lines,
        issueScans: server.issueScans,
        items: options.items,
      });
    }
    if (pathname.endsWith('/my-issue-scans')) {
      shared.push(await req.clone().json());
      return new Response(null, { status: 204 });
    }
    if (pathname.endsWith(':pick')) throw new TypeError('Failed to fetch');
    if (pathname.endsWith(':unpick-lots')) {
      unpicks.push(req.clone());
      return jsonResponse(server.lines[0]);
    }
    if (pathname.startsWith('/logistics/picking-carts/'))
      return jsonResponse(options.cart ?? { statusCode: 'READY', pickingOrderId: 7 });
    if (pathname === '/logistics/picking-carts:issue') {
      cartIssues.push(req.clone());
      if (options.takenCartId !== undefined && cartIssues.length === 1) {
        server.lines = server.lines.map((each) => ({
          ...each,
          pickedLots: each.pickedLots.map((lot) =>
            (lot as { cart?: { pickingCartId: number } }).cart?.pickingCartId ===
            options.takenCartId
              ? { ...lot, issuedQty: lot.qty }
              : lot,
          ),
        }));
        return jsonResponse(
          {
            code: 'STATE_LOCKED',
            message: '이미 출고한 대차입니다.',
            errors: [{ scope: 'screen', code: 'STATE_LOCKED', message: '이미 출고한 대차입니다.' }],
          },
          { status: 400 },
        );
      }
      if (server.issue === 'offline') throw new TypeError('Failed to fetch');
      if (server.issue === 'rejected')
        return jsonResponse(
          { code: 'INVALID_STATE', message: '보류', errors: options.issueErrors },
          { status: 400 },
        );
      const { pickingCartIds } = (await req.clone().json()) as { pickingCartIds: number[] };
      if (options.othersFinish === true) server.status = 'ISSUED';
      server.lines = server.lines.map((each) => ({
        ...each,
        pickedLots: each.pickedLots.map((lot) => {
          const { cart } = lot as { cart?: { pickingCartId: number } };
          return cart !== undefined && pickingCartIds.includes(cart.pickingCartId)
            ? { ...lot, issuedQty: lot.qty }
            : lot;
        }),
      }));
      return jsonResponse({ items: [] });
    }
    if (pathname === '/logistics/goods-issues' && req.method === 'POST') {
      issues.push(req.clone());
      if (server.issue === 'offline') throw new TypeError('Failed to fetch');
      if (server.issue === 'rejected')
        return jsonResponse(
          { code: 'INVALID_STATE', message: '보류', errors: options.issueErrors },
          { status: 400 },
        );
      const body = (await req.clone().json()) as { lines: { lotId: number }[] };
      const sent = new Set(body.lines.map((each) => each.lotId));
      server.lines = server.lines.map((each) => ({
        ...each,
        pickedLots: each.pickedLots.map((lot) =>
          sent.has(lot.lotId) ? { ...lot, issuedQty: lot.qty } : lot,
        ),
      }));
      return jsonResponse(
        {
          goodsIssue: { goodsIssueId: 900, goodsIssueNo: 'GI-1' },
          lines: options.issueLines ?? [],
        },
        { status: 201 },
      );
    }
    if (pathname === '/mdm/code-values') {
      const codes = options.issueTypes ?? ['SCRAP', 'PRODUCTION'];
      return jsonResponse(
        pageOf(
          codes.map((code, index) => ({
            code,
            codeName: code,
            nameKo: code,
            displayOrder: index,
            isActive: true,
          })),
        ),
      );
    }
    return jsonResponse(pageOf([]));
  };

  const view = renderWithProviders(
    <MemoryRouter>
      <SignedIn>
        {options.queuedPick === true ? <QueuedPick /> : null}
        <MaterialIssueScreen />
      </SignedIn>
    </MemoryRouter>,
    { fetch: createStubFetch([{ match: () => true, respond }]) },
  );

  return { issues, cartIssues, unpicks, lists, shared, server, view };
};

const label = (n: number) => `${BOX}-S${String(n)}`;
const row = (name: RegExp, timeout = 5000) => screen.findByRole('button', { name }, { timeout });
const orderRow = async (name: RegExp) => (await row(name)).closest('tr');
const card = () => screen.findByRole('region', { name: t.issueScreen.card });
const issueButton = (count: number) =>
  screen.findByRole('button', {
    name: count === 0 ? t.bags.issue : `${t.bags.issue} ${t.bags.count(count)}`,
  });
const passPartial = async (count: number) => {
  const only = screen.queryByRole('button', {
    name: new RegExp(`^${t.bags.issue} 소포장 ${String(count)}/\\d+$`),
  });
  if (only !== null) await userEvent.click(only);
};
const issueNow = async (count: number) => {
  const button = await issueButton(count);
  await waitFor(() => expect(button).toBeEnabled());
  await userEvent.click(button);
  await passPartial(count);
};
const linesOf = async (request: Request | undefined) =>
  ((await request?.clone().json()) as { lines: { lotId: number; issueQty: number }[] }).lines;
const openMore = async (name: string) => {
  const more = await screen.findByRole('button', { name: t.bags.more });
  await waitFor(() => expect(more).toBeEnabled());
  await userEvent.click(more);
  await userEvent.click(await screen.findByRole('menuitem', { name }));
};

beforeEach(() => {
  store.clear();
  disk.full = false;
  disk.failKey = '';
});

const refreshTicks = () => {
  const runs: { run: () => void; ms: number | undefined }[] = [];
  const start = window.setInterval.bind(window);
  vi.spyOn(window, 'setInterval').mockImplementation(((run: () => void, ms?: number) => {
    runs.push({ run, ms });
    return start(run, ms);
  }) as typeof window.setInterval);

  return {
    run: (ms: number) => {
      runs.filter((each) => each.ms === ms).forEach((each) => each.run());
    },
  };
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('자재 출고 목록', () => {
  it('열어 둔 목록을 정한 간격마다 다시 읽는다', async () => {
    const ticks = refreshTicks();
    const { lists } = mount();
    await row(/WH21/);
    const before = lists.length;

    act(() => {
      ticks.run(LIST_REFRESH_MS);
    });

    await waitFor(() => expect(lists.length).toBeGreaterThan(before));
    expect(await row(/WH21/)).toBeInTheDocument();
  });

  it('출고를 기다리는 요청만 묻고 도착지를 보인다', async () => {
    const { lists } = mount();

    expect(await orderRow(/WH21/)).toBeInTheDocument();
    expect(screen.getByRole('rowheader')).toHaveTextContent('12-31');
    expect(screen.getByRole('heading')).toHaveTextContent(`${t.issueScreen.waitingLegend}2`);
    expect(Object.fromEntries(lists[0]!)).toMatchObject({
      statusCode: 'REGISTERED',
      wholeLot: 'false',
      issueWaiting: 'true',
    });
  });

  it('라벨을 스캔하면 그 요청이 열리고 스캔한 라벨을 확인한 것으로 센다', async () => {
    const { lists } = mount();
    await row(/WH21/);

    scanLikeDevice(label(2));

    expect(await card()).toHaveTextContent('ABC-123');
    expect(await card()).toHaveTextContent(label(2));
    expect(await card()).toHaveTextContent('25/75 EA');
    expect(await issueButton(1)).toBeEnabled();
    await waitFor(() => expect(scanTotal()).toBe('25/75'));
    expect(lists.some((each) => each.get('waitingLotNo') === label(2))).toBe(true);
  });

  it('요청을 찾는 동안 이어서 스캔한 라벨도 모두 센다', async () => {
    mount();
    await row(/WH21/);

    scanLikeDevice(label(1));
    scanLikeDevice(label(2));
    scanLikeDevice(label(3));

    expect(await issueButton(3)).toBeEnabled();
  });

  it('출고 대기가 아닌 라벨과 연결 실패를 가려 알리고, 다시 스캔할 수 있다', async () => {
    mount();
    await row(/WH21/);

    scanLikeDevice('NOPE');
    expect(await screen.findByText(t.issueScreen.notWaiting)).toBeInTheDocument();
    scanLikeDevice(label(1));
    expect(await issueButton(1)).toBeInTheDocument();
  });

  it('연결이 안 되면 다시 스캔하라고 알린다', async () => {
    mount({ lookup: 'offline' });
    await row(/WH21/);

    scanLikeDevice(label(1));
    expect(await screen.findByText(t.issueScreen.lookupFailed)).toBeInTheDocument();
  });

  it('여러 요청에 걸린 라벨이면 그 요청만 보이고, 고른 요청에서 센다', async () => {
    mount({
      lines: [line([bag(1, { lotNo: 'WHOLE', splitFromLot: null })])],
      found: { WHOLE: [7, 8] },
    });
    await row(/WH21/);

    scanLikeDevice('WHOLE');
    expect(await screen.findByText(t.issueScreen.several(2))).toBeInTheDocument();
    await userEvent.click(await row(/WH22/));

    expect(await issueButton(1)).toBeInTheDocument();
  });
});

describe('출고 화면 목록', () => {
  const two = () => [
    line([bag(1)]),
    line([bag(8), bag(9)], {
      pickingLineId: 42,
      itemId: 32,
      itemCode: 'XYZ-9',
      itemName: '나사',
    }),
  ];
  const codes = () =>
    screen
      .getAllByRole('row')
      .slice(1)
      .map((each) =>
        each.querySelector('.pick-table__code')?.textContent?.replaceAll('\u2011', '-'),
      );

  it('스캔하던 자재를 맨 위에, 다 스캔한 자재를 맨 아래에 둔다', async () => {
    mount({ lines: two() });
    await userEvent.click(await row(/WH21/));
    await waitFor(() => expect(scanTotal()).toBe('0/75'));
    expect(codes()).toEqual(['ABC-123', 'XYZ-9']);

    scanLikeDevice(label(1));
    await issueButton(1);
    expect(codes()).toEqual(['XYZ-9', 'ABC-123']);
  });

  it('소포장마다 담긴 수량이 달라도 라벨 수가 아니라 수량을 더해 보인다', async () => {
    mount({ lines: [line([bag(1, { qty: 10 }), bag(2, { qty: 20 })])] });
    await userEvent.click(await row(/WH21/));
    await waitFor(() => expect(scanTotal()).toBe('0/30'));

    scanLikeDevice(label(2));

    await waitFor(() => expect(scanTotal()).toBe('20/30'));
    expect(await card()).toHaveTextContent('20/30 EA');
    expect(screen.getByRole('table')).toHaveTextContent('20/30 EA');
  });

  it('필터로 품목을 찾고, 다 스캔한 것만 본다', async () => {
    mount({ lines: two() });
    await userEvent.click(await row(/WH21/));
    await waitFor(() => expect(scanTotal()).toBe('0/75'));
    await userEvent.click(screen.getByRole('button', { name: messages.common.itemFilter.toggle }));
    await userEvent.type(screen.getByRole('searchbox', { name: t.issueScreen.search }), '나사');
    expect(codes()).toEqual(['XYZ-9']);

    await userEvent.click(screen.getByRole('button', { name: t.lines.doneOnly }));
    expect(screen.getByText(t.issueScreen.noneScanned)).toBeInTheDocument();
  });

  it('진척 막대는 요청 품목 수를 그대로 두고 다 출고한 품목만큼 찬다', async () => {
    mount({ lines: two() });
    expect(await orderRow(/WH21/)).toHaveTextContent('0/12');

    scanLikeDevice(label(1));
    await issueButton(1);
    act(() => {
      runBackStep();
    });
    expect(await orderRow(/WH21/)).toHaveTextContent('0/12');

    await userEvent.click(await row(/WH21/));
    await issueNow(1);
    expect(await screen.findByRole('img', { name: t.orders.pickedOf(1, 12) })).toBeInTheDocument();
  });

  it('안쪽 제목에도 목록과 같은 자재 종류 수를 보이고, 스캔만으로는 바뀌지 않는다', async () => {
    mount({ lines: two() });
    await userEvent.click(await row(/WH21/));
    expect(await screen.findByText(t.issueScreen.issuedKinds(0, 12))).toBeInTheDocument();

    scanLikeDevice(label(1));
    await issueNow(1);
    await userEvent.click(await row(/WH21/));
    expect(await screen.findByText(t.issueScreen.issuedKinds(1, 12))).toBeInTheDocument();
  });

  it('다 출고한 품목 수를 주지 않는 서버에서는 진척 막대를 보이지 않는다', async () => {
    mount();
    expect(within((await orderRow(/WH22/))!).queryByRole('img')).toBeNull();
    expect(within((await orderRow(/WH21/))!).getByRole('img')).toBeInTheDocument();
  });

  it('출고 대기 목록을 도착지로 찾는다', async () => {
    mount();
    await row(/WH21/);
    await userEvent.click(screen.getByRole('button', { name: messages.common.itemFilter.toggle }));
    await userEvent.type(screen.getByRole('searchbox', { name: t.orders.search }), 'wh22');

    expect(await row(/WH22/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /WH21/ })).toBeNull();
  });
});

describe('스캔한 소포장 출고', () => {
  it('스캔한 것만 출고하고 목록으로 돌아간다', async () => {
    const { issues } = mount();
    await row(/WH21/);
    scanLikeDevice(label(1));
    await issueButton(1);
    scanLikeDevice(label(2));
    await issueNow(2);

    expect(await screen.findByRole('status')).toHaveTextContent('WH21 소포장 2개 출고했습니다');
    expect(await orderRow(/WH21/)).toHaveTextContent('0/12');
    expect(issues).toHaveLength(1);
    expect(issues[0]!.headers.get('X-Worker-No')).toBe(WORKER_NO);
    expect(await issues[0]!.clone().json()).toMatchObject({
      issueTypeCode: 'PRODUCTION',
      sourceDocumentId: 7,
      postImmediately: true,
    });
    expect(await linesOf(issues[0])).toEqual([
      expect.objectContaining({ lotId: 101, issueQty: 25, sourceLocationId: 21 }),
      expect.objectContaining({ lotId: 102, issueQty: 25, sourceLocationId: 21 }),
    ]);
  });

  it('원래 LOT 라벨, 목록에 없는 것, 두 번 스캔, 이미 나간 소포장을 가려 알린다', async () => {
    mount({ lines: [line([bag(1), bag(2, { issuedQty: 25 })])] });
    await userEvent.click(await row(/WH21/));
    await waitFor(() => expect(scanTotal()).toBe('0/25'));

    scanLikeDevice(BOX);
    expect(await screen.findByText(t.bags.box)).toBeInTheDocument();
    scanLikeDevice('OTHER');
    expect(await screen.findByText(t.bags.other)).toBeInTheDocument();
    scanLikeDevice(label(2));
    expect(await screen.findByText(t.bags.issued)).toBeInTheDocument();
    scanLikeDevice(label(1));
    await issueButton(1);
    scanLikeDevice(label(1));
    expect(await screen.findByText(t.bags.again)).toBeInTheDocument();
  });

  it('나누지 않은 LOT도 원래 라벨을 스캔해야 나간다', async () => {
    const { issues } = mount({
      lines: [
        line([bag(1)]),
        line([bag(9, { lotNo: 'WHOLE', qty: 40, splitFromLot: null })], {
          pickingLineId: 42,
          itemId: 32,
          itemCode: 'ABC-124',
        }),
      ],
    });
    await row(/WH21/);
    scanLikeDevice(label(1));
    await issueNow(1);

    await waitFor(() => expect(issues).toHaveLength(1));
    expect((await linesOf(issues[0])).map((each) => each.lotId)).toEqual([101]);
  });

  it('목록에 다녀와도 스캔한 소포장을 기억한다', async () => {
    mount();
    await row(/WH21/);
    scanLikeDevice(label(1));
    await issueButton(1);
    act(() => {
      runBackStep();
    });
    await userEvent.click(await row(/WH21/));

    expect(await issueButton(1)).toBeInTheDocument();
  });

  it('출고를 연달아 눌러도 한 건만 나간다', async () => {
    const { issues } = mount();
    await row(/WH21/);
    scanLikeDevice(label(1));
    const button = await issueButton(1);
    await waitFor(() => expect(button).toBeEnabled());
    await userEvent.click(button);
    const only = await screen.findByRole('button', {
      name: `${t.bags.issue} ${t.bags.partialCount(1, 3, 0, 0)}`,
    });
    act(() => {
      only.click();
      only.click();
      only.click();
    });

    await screen.findByRole('status');
    expect(issues).toHaveLength(1);
  });

  it('다른 PDA가 먼저 출고했으면 보내지 않고 바뀐 것을 알린다', async () => {
    const { issues, server } = mount();
    await row(/WH21/);
    scanLikeDevice(label(1));
    await issueButton(1);
    scanLikeDevice(label(2));
    await issueButton(2);
    server.lines = [line([bag(1, { issuedQty: 25 }), bag(2), bag(3)])];
    await issueNow(2);

    expect(await screen.findByText(t.bags.changed)).toBeInTheDocument();
    expect(screen.getByText(label(1))).toBeInTheDocument();
    expect(issues).toHaveLength(0);
    await issueNow(1);
    await waitFor(() => expect(issues).toHaveLength(1));
    expect((await linesOf(issues[0])).map((each) => each.lotId)).toEqual([102]);
  });

  it('작업 중에 다른 기기가 내보낸 소포장은 스스로 목록과 스캔에서 빼고 알린다', async () => {
    const ticks = refreshTicks();
    const { server } = mount();
    await row(/WH21/);
    scanLikeDevice(label(1));
    await issueButton(1);
    scanLikeDevice(label(2));
    await issueButton(2);

    server.lines = [line([bag(1, { issuedQty: 25 }), bag(2), bag(3)])];
    await act(async () => {
      ticks.run(PICKING_REFRESH_MS);
      await Promise.resolve();
    });

    expect(await screen.findByText(t.bags.takenElsewhere)).toBeInTheDocument();
    expect(screen.getByText(label(1))).toBeInTheDocument();
    expect(await issueButton(1)).toBeEnabled();
    await waitFor(() => expect(scanTotal()).toBe('25/50'));
  });

  it('다른 PDA에서 스캔한 것도 함께 세고, 내가 스캔한 것만 출고한다', async () => {
    const { issues } = mount({ issueScans: [scansOf(8, [102])] });
    await userEvent.click(await row(/WH21/));
    await waitFor(() => expect(scanTotal()).toBe('25/75'));
    expect(screen.getByRole('button', { name: t.bags.issue })).toBeDisabled();

    scanLikeDevice(label(2));
    expect(await screen.findByText(t.bags.again)).toBeInTheDocument();

    scanLikeDevice(label(1));
    await waitFor(() => expect(scanTotal()).toBe('50/75'));
    const button = await issueButton(1);
    await waitFor(() => expect(button).toBeEnabled());
    await userEvent.click(button);
    expect(await screen.findByText(t.bags.partialTitle(t.bags.count(1)))).toBeInTheDocument();
    await passPartial(1);

    await waitFor(() => expect(issues).toHaveLength(1));
    expect((await linesOf(issues[0])).map((each) => each.lotId)).toEqual([101]);
  });

  it('남은 것을 다른 PDA에서 모두 스캔했으면 묻지 않고 내 것만 출고한다', async () => {
    const { issues } = mount({ issueScans: [scansOf(8, [102, 103])] });
    await row(/WH21/);
    scanLikeDevice(label(1));
    const button = await issueButton(1);
    await waitFor(() => expect(button).toBeEnabled());
    await userEvent.click(button);

    await waitFor(() => expect(issues).toHaveLength(1));
    expect((await linesOf(issues[0])).map((each) => each.lotId)).toEqual([101]);
  });

  it('앱을 다시 켜면 이 PDA에서 스캔한 것을 되살리고, 이미 나간 것은 뺀다', async () => {
    const { shared } = mount({
      lines: [line([bag(1), bag(2, { issuedQty: 25 }), bag(3)])],
      issueScans: [scansOf(7, [101, 102])],
    });
    await userEvent.click(await row(/WH21/));

    expect(await issueButton(1)).toBeInTheDocument();
    await waitFor(() => expect(scanTotal()).toBe('25/50'));
    await waitFor(() => expect(shared).toHaveLength(1), { timeout: 3_000 });
    expect(shared).toEqual([{ lots: [{ pickingLineId: 41, lotId: 101 }], pickingCartIds: [] }]);
  });

  it('스캔하는 사이 먼저 찍은 것은 되살린 스캔과 함께 남는다', async () => {
    mount({ issueScans: [scansOf(7, [101])] });
    await row(/WH21/);
    scanLikeDevice(label(3));

    expect(await issueButton(2)).toBeInTheDocument();
  });

  it('이미 끝난 요청이면 막고 알린다', async () => {
    const { issues } = mount({ status: 'POSTED' });
    await row(/WH21/);
    scanLikeDevice(label(1));

    expect(await screen.findByText(t.orders.closed)).toBeInTheDocument();
    expect(await issueButton(1)).toBeDisabled();
    expect(issues).toHaveLength(0);
  });

  it('다 나간 요청에는 끝났다는 안내 하나만 보인다', async () => {
    mount({ status: 'POSTED', lines: [line([bag(1, { issuedQty: 25 })])] });
    await userEvent.click(await row(/WH21/));

    expect(await screen.findByText(t.orders.closed)).toBeInTheDocument();
    expect(screen.queryByText(t.bags.noneOpen)).toBeNull();
  });

  it('출고를 누른 순간 이미 끝난 요청이면 안내를 한 번만 보인다', async () => {
    const { issues, server } = mount({ lines: [line([bag(1)])] });
    await row(/WH21/);
    scanLikeDevice(label(1));
    const button = await issueButton(1);
    await waitFor(() => expect(button).toBeEnabled());
    server.status = 'POSTED';
    await userEvent.click(button);

    expect(await screen.findByText(t.orders.closed)).toBeInTheDocument();
    await waitFor(() => expect(button).toBeDisabled());
    expect(screen.getAllByText(t.orders.closed)).toHaveLength(1);
    expect(issues).toHaveLength(0);
  });

  it('연결이 끊기면 전송 대기에 담고, 다시 열어도 같은 소포장을 또 내지 않는다', async () => {
    const { issues, server } = mount({ issue: 'offline' });
    await row(/WH21/);
    scanLikeDevice(label(1));
    await issueNow(1);

    expect(await screen.findByRole('status')).toHaveTextContent('전송 대기');
    await userEvent.click(await row(/WH21/));
    expect(await screen.findByText(t.issueQueued)).toBeInTheDocument();
    await waitFor(() => expect(scanTotal()).toBe('0/50'));

    server.issue = 'ok';
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    await waitFor(() => expect(screen.queryByText(t.issueQueued)).toBeNull());
    expect(new Set(issues.map((each) => each.headers.get('Idempotency-Key'))).size).toBe(1);
  });

  it('거부되면 사유와 전송 실패 기록으로 가는 길을 보인다', async () => {
    mount({ issue: 'rejected' });
    await row(/WH21/);
    scanLikeDevice(label(1));
    await issueNow(1);

    expect(await screen.findByText(t.rejected.title)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: t.rejected.action })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: t.issueScreen.toList }));
    expect(await orderRow(/WH21/)).toBeInTheDocument();
  });

  it('거부 사유는 서버의 줄 번호 대신 품목과 LOT으로 보인다', async () => {
    const message = '이미 출고한 수량을 제외한 피킹 잔량을 넘습니다.';
    mount({
      issue: 'rejected',
      issueErrors: [{ scope: 'field', field: 'lines[0].issueQty', code: 'RANGE', message }],
    });
    await row(/WH21/);
    scanLikeDevice(label(1));
    await issueNow(1);

    expect(await screen.findByText(`ABC-123 · ${label(1)}: ${message}`)).toBeInTheDocument();
  });

  it('최신 내용을 다시 읽지 못하면 출고하지 않는다', async () => {
    const { issues, server } = mount();
    await row(/WH21/);
    scanLikeDevice(label(1));
    const button = await issueButton(1);
    await waitFor(() => expect(button).toBeEnabled());
    server.detailFails = true;
    await userEvent.click(button);
    await passPartial(1);

    expect(await screen.findByText(t.reviewFailed)).toBeInTheDocument();
    expect(issues).toHaveLength(0);

    scanLikeDevice(label(2));
    server.detailFails = false;
    await issueNow(2);
    await waitFor(() => expect(issues).toHaveLength(1));
  });

  it('피킹이 전송 대기에 있으면 전송될 때까지 출고를 막는다', async () => {
    const { issues } = mount({ queuedPick: true });
    await row(/WH21/);
    scanLikeDevice(label(1));

    expect(await screen.findByText(t.bags.lockedPicks)).toBeInTheDocument();
    expect(await issueButton(1)).toBeDisabled();
    expect(issues).toHaveLength(0);
  });

  it('내보낸 기록을 저장하지 못해도 결과를 알린다', async () => {
    const { issues } = mount();
    await row(/WH21/);
    scanLikeDevice(label(1));
    await issueButton(1);
    disk.failKey = ISSUED_KEY;
    await issueNow(1);

    expect(await screen.findByRole('status')).toHaveTextContent('출고했습니다');
    expect(issues).toHaveLength(1);
  });

  it('고를 출고 유형이 없으면 알리고 막는다', async () => {
    mount({ issueTypes: [] });
    await row(/WH21/);
    scanLikeDevice(label(1));

    expect(await screen.findByText(t.noIssueType)).toBeInTheDocument();
    expect(await issueButton(1)).toBeDisabled();
  });

  it('기기에 저장하지 못하면 내보낸 것으로 세지 않는다', async () => {
    const { issues } = mount();
    await row(/WH21/);
    scanLikeDevice(label(1));
    await issueButton(1);
    disk.full = true;
    await issueNow(1);

    expect(await screen.findByText(t.saveFailed)).toBeInTheDocument();
    expect(await issueButton(1)).toBeEnabled();
    expect(issues).toHaveLength(0);
  });

  it('생산 투입 유형이 없으면 고르기 전에는 막는다', async () => {
    mount({ issueTypes: ['SCRAP'] });
    await row(/WH21/);
    scanLikeDevice(label(1));

    expect(await screen.findByText(t.issueTypeLabel)).toBeInTheDocument();
    expect(await issueButton(1)).toBeDisabled();
  });

  it('출고하면서 서버가 새로 나눈 LOT은 라벨을 인쇄하라고 알린다', async () => {
    mount({
      lines: [line([bag(1, { lotNo: 'WHOLE', splitFromLot: null })])],
      issueLines: [
        {
          pickingLineId: 41,
          itemId: 31,
          lotId: 300,
          lotNo: 'WHOLE-S1',
          splitFromLotNo: 'WHOLE',
          issueQty: 25,
          uomId: 9,
        },
      ],
    });
    await row(/WH21/);
    scanLikeDevice('WHOLE');
    await issueNow(1);

    expect(await screen.findByText(t.sent.splitHead(1))).toBeInTheDocument();
    expect(screen.getByText('WHOLE-S1')).toBeInTheDocument();
  });

  it('묶음으로 출고하면 묶음 라벨을 안내한다', async () => {
    const { issues } = mount();
    await row(/WH21/);
    scanLikeDevice(label(1));
    await issueButton(1);
    await openMore(t.submitBundle);
    await passPartial(1);

    expect(await screen.findByText(t.sent.bundleTitle)).toBeInTheDocument();
    expect(await issues[0]!.clone().json()).toMatchObject({ bundled: true });
  });

  it('스캔한 것이 없으면 묶음으로 출고가 꺼져 있고, 메뉴를 연 채 스캔해도 메뉴가 눌리지 않는다', async () => {
    mount();
    await userEvent.click(await row(/WH21/));
    const more = await screen.findByRole('button', { name: t.bags.more });
    await waitFor(() => expect(more).toBeEnabled());
    await userEvent.click(more);

    expect(screen.getByRole('menuitem', { name: t.submitBundle })).toBeDisabled();
    expect(screen.getByRole('menuitem', { name: t.bags.fix })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    expect(screen.getByRole('menu', { name: t.bags.more })).toBeInTheDocument();
  });

  it('묶음 출고가 전송 대기에 담기면 전송 뒤 묶음 라벨을 인쇄하라고 알린다', async () => {
    mount({ issue: 'offline' });
    await row(/WH21/);
    scanLikeDevice(label(1));
    await issueButton(1);
    await openMore(t.submitBundle);
    await passPartial(1);

    expect(await screen.findByText(t.queued.title)).toBeInTheDocument();
    expect(screen.getByText(t.queued.bundleLabels(1))).toBeInTheDocument();
    expect(screen.queryByText(t.sent.bundleTitle)).toBeNull();
  });

  it.each([false, true])(
    '덜 스캔하면 먼저 묻고, 마저 스캔하거나 스캔한 것만 출고한다 (묶음 %s)',
    async (bundled) => {
      const { issues } = mount();
      const ask = async () => {
        if (bundled) {
          await openMore(t.submitBundle);
          return;
        }
        const button = await issueButton(1);
        await waitFor(() => expect(button).toBeEnabled());
        await userEvent.click(button);
      };
      await row(/WH21/);
      scanLikeDevice(label(1));
      await issueButton(1);

      await ask();
      const dialog = await screen.findByRole('dialog', {
        name: t.bags.partialTitle(t.bags.count(2)),
      });
      await userEvent.click(within(dialog).getByRole('button', { name: t.bags.keepScanning }));
      expect(
        screen.queryByRole('dialog', { name: t.bags.partialTitle(t.bags.count(2)) }),
      ).toBeNull();
      expect(issues).toHaveLength(0);

      await ask();
      await userEvent.click(
        await screen.findByRole('button', {
          name: `${t.bags.issue} ${t.bags.partialCount(1, 3, 0, 0)}`,
        }),
      );
      await waitFor(() => expect(issues).toHaveLength(1));
      expect(await linesOf(issues[0])).toEqual([expect.objectContaining({ lotId: 101 })]);
    },
  );

  it('모두 스캔하면 묻지 않고 출고한다', async () => {
    const { issues } = mount({ lines: [line([bag(1)])] });
    await row(/WH21/);
    scanLikeDevice(label(1));
    const button = await issueButton(1);
    await waitFor(() => expect(button).toBeEnabled());
    await userEvent.click(button);

    await waitFor(() => expect(issues).toHaveLength(1));
  });
});

describe('대차 출고', () => {
  const cartOf = (id: number, cartNo: number) => ({
    pickingCartId: id,
    cartNo,
    qty: 50,
    cartLoadQty: 50,
    closed: false,
    printable: true,
    labelPrinted: true,
  });
  const twoCarts = () => [
    line(
      [
        bag(1, { cart: cartOf(501, 1) }),
        bag(2, { cart: cartOf(501, 1) }),
        bag(3, { cart: cartOf(502, 2) }),
        bag(4, { cart: cartOf(502, 2) }),
      ],
      { cartLoadQty: 50 },
    ),
    line([bag(9)], { pickingLineId: 49, itemId: 32, itemCode: 'ABC-999' }),
  ];
  const cartLabel = (id: number, number = 1) => `OMF-CART|${String(id)}|PK-7|${String(number)}`;
  const cartRow = async (number: number) =>
    (await screen.findByText(t.cart.name(number), { selector: 'td span' })).closest('tr');
  const scanCarts = async (...numbers: number[]) => {
    for (const number of numbers) {
      scanLikeDevice(cartLabel(500 + number, number));
      await waitFor(async () => expect(await cartRow(number)).toHaveAttribute('data-done', 'true'));
    }
  };
  const issueCarts = async (what: string) => {
    const button = await screen.findByRole('button', { name: `${t.bags.issue} ${what}` });
    await waitFor(() => expect(button).toBeEnabled());
    await userEvent.click(button);
  };
  const open = async () => {
    await userEvent.click(await row(/WH21/));
    await cartRow(1);
  };

  it('대차 라벨을 스캔한 대차만 한 번에 출고하고, 남은 대차를 이어서 보인다', async () => {
    const { issues, cartIssues } = mount({ lines: twoCarts() });
    await open();

    await waitFor(() => expect(scanTotal()).toBe('0/27'));
    expect(await screen.findByRole('button', { name: t.bags.issue })).toBeDisabled();
    await scanCarts(1);
    await issueCarts(t.cart.count(1));

    expect(
      await screen.findByText(t.issueScreen.sent(`WH21 ${t.cart.count(1)}`)),
    ).toBeInTheDocument();
    expect(cartIssues).toHaveLength(1);
    expect(await cartIssues[0]!.clone().json()).toMatchObject({ pickingCartIds: [501] });
    expect(cartIssues[0]!.headers.get('Idempotency-Key')).not.toBeNull();
    expect(issues).toHaveLength(0);
    await waitFor(() => expect(screen.queryByText(t.cart.name(1))).not.toBeInTheDocument());
    expect(await cartRow(2)).toHaveAttribute('data-done', 'false');
  });

  it('내 대차를 내는 사이 다른 PDA가 나머지를 모두 출고했으면 목록으로 돌아간다', async () => {
    mount({ lines: twoCarts(), othersFinish: true });
    await open();
    await scanCarts(1);
    await issueCarts(t.cart.count(1));

    expect(
      await screen.findByText(t.issueScreen.sent(`WH21 ${t.cart.count(1)}`)),
    ).toBeInTheDocument();
    expect(await row(/WH21/)).toBeInTheDocument();
    expect(screen.queryByText(t.orders.closed)).not.toBeInTheDocument();
  });

  it('내 대차를 낸 뒤 남은 것을 다른 PDA가 끝내도 목록으로 돌아간다', async () => {
    const { server } = mount({ lines: twoCarts() });
    await open();
    await scanCarts(1);
    await issueCarts(t.cart.count(1));
    await waitFor(() => expect(screen.queryByText(t.cart.name(1))).not.toBeInTheDocument());

    server.status = 'ISSUED';
    await waitFor(() => expect(screen.queryByText(t.cart.name(2))).not.toBeInTheDocument(), {
      timeout: 8000,
    });
    expect(await row(/WH21/)).toBeInTheDocument();
    expect(screen.queryByText(t.orders.closed)).not.toBeInTheDocument();
  });

  it('대차 두 대와 소포장을 함께 내면 대차는 한 요청, 소포장은 따로 나간다', async () => {
    const { issues, cartIssues } = mount({ lines: twoCarts() });
    await open();
    await scanCarts(1, 2);
    scanLikeDevice(label(9));
    await issueCarts(t.cart.with(t.cart.count(2), t.bags.count(1)));

    await waitFor(() => expect(issues).toHaveLength(1));
    expect(await cartIssues[0]!.clone().json()).toMatchObject({ pickingCartIds: [501, 502] });
    expect((await linesOf(issues[0])).map((each) => each.lotId)).toEqual([109]);
    expect(await row(/WH21/)).toBeInTheDocument();
  });

  it('덜 스캔한 것을 물을 때 남은 대차와 소포장을 함께 알린다', async () => {
    const [carts] = twoCarts();
    const rest = { pickingLineId: 49, itemId: 32, itemCode: 'ABC-999' };
    mount({ lines: [carts!, line([bag(9), bag(10)], rest)] });
    await open();
    await scanCarts(1);
    scanLikeDevice(label(9));
    await issueCarts(t.cart.with(t.cart.count(1), t.bags.count(1)));

    const left = t.cart.with(t.cart.count(1), t.bags.count(1));
    const dialog = await screen.findByRole('dialog', { name: t.bags.partialTitle(left) });
    expect(
      within(dialog).getByRole('button', { name: `${t.bags.issue} 대차 1/2, 소포장 1/2` }),
    ).toBeInTheDocument();
  });

  it('첫 화면에서 대차 라벨을 스캔하면 그 요청을 열고 대차를 확인한다', async () => {
    mount({ lines: twoCarts() });
    await row(/WH21/);
    scanLikeDevice(cartLabel(502, 2));

    await waitFor(async () => expect(await cartRow(2)).toHaveAttribute('data-done', 'true'));
    expect(await cartRow(1)).toHaveAttribute('data-done', 'false');
  });

  const partlyLoaded = (closed: boolean, remainingQty: number) => ({
    lines: [line([bag(1, { cart: { ...cartOf(501, 1), qty: 25, closed } })], { cartLoadQty: 50 })],
    items: [{ itemId: 31, remainingQty }],
  });

  it('덜 찼고 마감하지 않은 대차는 스캔해도 출고할 수 없다', async () => {
    mount(partlyLoaded(false, 25));
    await open();
    scanLikeDevice(cartLabel(501));

    expect(await screen.findByRole('link', { name: t.cart.toPicking })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.bags.issue })).toBeDisabled();
  });

  it.each([
    ['마감한', true, 25],
    ['요청을 다 피킹한', false, 0],
  ])('덜 찼어도 %s 대차는 출고한다', async (_, closed, remainingQty) => {
    const { cartIssues } = mount(partlyLoaded(closed, remainingQty));
    await open();
    await scanCarts(1);
    await issueCarts(t.cart.count(1));

    await waitFor(() => expect(cartIssues).toHaveLength(1));
  });

  it('대차에 담은 자재의 라벨을 스캔하면 대차 라벨을 스캔하라고 알린다', async () => {
    mount({ lines: twoCarts() });
    await open();
    scanLikeDevice(label(4));

    expect(await screen.findByText(t.cart.useLabel)).toBeInTheDocument();
    expect(await cartRow(2)).toHaveAttribute('data-done', 'false');
  });

  it.each([
    [{ statusCode: 'ISSUED', pickingOrderId: 7 }, t.cart.issued],
    [{ statusCode: 'VOIDED', pickingOrderId: 7 }, t.cart.voided],
    [{ statusCode: 'READY', pickingOrderId: 8 }, t.cart.otherOrder],
  ])('목록에 없는 대차 라벨은 까닭을 알린다 %o', async (cart, text) => {
    mount({ lines: twoCarts(), cart });
    await open();
    scanLikeDevice(cartLabel(777));

    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it('스캔한 뒤 대차에서 자재가 빠졌으면 보내지 않고 알린다', async () => {
    const { cartIssues, server } = mount({ lines: twoCarts() });
    await open();
    await scanCarts(1);
    server.lines = server.lines.map((each) => ({
      ...each,
      pickedLots: each.pickedLots
        .filter((lot) => lot.lotId !== 101)
        .map((lot) => (lot.lotId === 102 ? { ...lot, cart: cartOf(503, 3) } : lot)),
    }));
    await issueCarts(t.cart.count(1));

    expect(await screen.findByText(t.bags.changed)).toBeInTheDocument();
    expect(cartIssues).toHaveLength(0);
    expect(await cartRow(3)).toHaveAttribute('data-done', 'false');
  });

  it('출고하는 사이 다른 기기가 대차를 먼저 내보냈으면 그 대차만 빼고 나머지 스캔을 남긴다', async () => {
    const { issues, cartIssues } = mount({ lines: twoCarts(), takenCartId: 501 });
    await open();
    await scanCarts(1, 2);
    scanLikeDevice(label(9));
    await issueCarts(t.cart.with(t.cart.count(2), t.bags.count(1)));

    expect(await screen.findByText(t.bags.takenElsewhere)).toBeInTheDocument();
    expect(screen.getByText(`ABC-123 ${t.cart.name(1)}`)).toBeInTheDocument();
    expect(screen.queryByText(t.rejected.title)).not.toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText(t.returned.title('2'))).not.toBeInTheDocument());
    expect(issues).toHaveLength(0);

    await issueCarts(t.cart.with(t.cart.count(1), t.bags.count(1)));
    await waitFor(() => expect(issues).toHaveLength(1));
    expect(await cartIssues[1]!.clone().json()).toMatchObject({ pickingCartIds: [502] });
  });

  it('대차 출고가 거부되면 사유를 보인다', async () => {
    mount({
      lines: twoCarts(),
      issue: 'rejected',
      issueErrors: [{ scope: 'screen', code: 'STATE_LOCKED', message: '보류된 LOT이 있습니다' }],
    });
    await open();
    await scanCarts(1);
    await issueCarts(t.cart.count(1));

    expect(await screen.findByText(t.rejected.title)).toBeInTheDocument();
    expect(screen.getByText('보류된 LOT이 있습니다')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: t.issueScreen.toList }));
    await open();
    expect(await cartRow(1)).toHaveAttribute('data-done', 'true');
  });

  it('연결이 끊기면 전송 대기에 담고 그 대차를 목록에서 뺀다', async () => {
    mount({ lines: twoCarts(), issue: 'offline' });
    await open();
    await scanCarts(1);
    await issueCarts(t.cart.count(1));

    expect(await screen.findByText(t.queued.description)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText(t.cart.name(1))).not.toBeInTheDocument());
    expect(await screen.findByText(t.issueQueued)).toBeInTheDocument();
  });
});

describe('소포장 수 고치기', () => {
  it('스캔한 소포장도 골라 뺄 수 있다', async () => {
    const { unpicks } = mount();
    await row(/WH21/);
    scanLikeDevice(label(1));
    await issueButton(1);
    await openMore(t.bags.fix);

    await userEvent.click(screen.getByRole('button', { name: '230007-S1 확인함' }));
    await userEvent.click(screen.getByRole('button', { name: '230007-S3 확인 전' }));
    await userEvent.click(
      screen.getByRole('button', { name: `${t.bags.fixSubmit} ${t.bags.fixCount(2)}` }),
    );
    const dialog = await screen.findByRole('dialog', { name: t.bags.fixTitle(2) });
    await userEvent.click(
      within(dialog).getByRole('button', { name: `${t.bags.fixSubmit} ${t.bags.fixCount(2)}` }),
    );

    expect(await screen.findByText(t.bags.fixDone(2))).toBeInTheDocument();
    expect(new URL(unpicks[0]!.url).pathname).toBe(
      '/logistics/picking-orders/7/lines/41:unpick-lots',
    );
    expect(((await unpicks[0]!.json()) as { lotIds: number[] }).lotIds).toEqual([101, 103]);
  });

  it('전체 단추는 그 박스의 소포장을 모두 고르고 다시 누르면 푼다', async () => {
    mount({ lines: [line([bag(1), bag(2)])] });
    await userEvent.click(await row(/WH21/));
    await openMore(t.bags.fix);
    await userEvent.click(screen.getByRole('button', { name: '230007-S1 확인 전' }));

    const all = screen.getByRole('button', { name: /전체$/ });
    await userEvent.click(all);
    expect(
      screen.getByRole('button', { name: `${t.bags.fixSubmit} ${t.bags.fixCount(2)}` }),
    ).toBeInTheDocument();
    await userEvent.click(all);
    expect(screen.getByRole('button', { name: t.bags.fixSubmit })).toBeInTheDocument();
  });
});
