import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { runBackStep } from '../../../patterns/back-step';
import { plantToday } from '../../../patterns/plant-time';
import { useWorkerSession } from '../../../patterns/worker-session';
import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../../../test/api-harness';
import { StockInquiryScreen } from '../screen';

vi.mock('../../../patterns/error-tone', () => ({ playErrorTone: () => undefined }));

const token = vi.hoisted(() => ({ value: null as string | null }));
vi.mock('../../../patterns/device-token', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../../patterns/device-token')>();

  return { ...original, currentDeviceToken: () => token.value ?? original.currentDeviceToken() };
});

const ME = { workerNo: '100027', workerName: '홍길동' };
const OWN = 62;

const SignedIn = () => {
  const { signIn } = useWorkerSession();

  useEffect(() => {
    signIn(ME);
  }, [signIn]);

  return <StockInquiryScreen />;
};

type Reply = () => Response | Promise<Response>;

interface Sent {
  path: string;
  key: string | null;
  worker: string | null;
  body: unknown;
}

interface Server {
  ownTypeCode: string;
  linkedWarehouseId: number | null;
  free: Record<string, unknown>[];
  freeFails: boolean;
  requests: Record<string, unknown>[];
  linesOf: Record<number, Record<string, unknown>[]>;
  listQueries: URLSearchParams[];
  freeQueries: URLSearchParams[];
  createReplies: Reply[];
  cancelReplies: Reply[];
  created: Sent[];
  cancelled: Sent[];
}

const free = (warehouseId: number, freeQty: number) => ({
  warehouseId,
  itemId: 31,
  availableQty: freeQty,
  plannedQty: 0,
  freeQty,
});

const issueRequest = (id: number, over: Record<string, unknown> = {}) => ({
  materialIssueRequestId: id,
  issueRequestNo: `MIR-${String(id)}`,
  workOrderId: null,
  destinationLocationId: 9,
  statusCode: 'REGISTERED',
  requestTypeCode: 'REPLENISHMENT',
  replenishmentOriginCode: 'DIRECT',
  replenishmentStatus: 'DISPATCHED',
  sourceWarehouseId: 64,
  destinationWarehouseId: OWN,
  releasedAt: '2026-12-25T03:20:00Z',
  versionNo: 4,
  lineCount: 1,
  requestedWorkerNo: ME.workerNo,
  requestedWorkerName: ME.workerName,
  qtySummary: { requestedQty: 300, issuedQty: 0, closedQty: 0, uomCode: 'EA' },
  receiptSummary: { issuedCount: 0, receivedCount: 0 },
  ...over,
});

const newServer = (over: Partial<Server> = {}): Server => ({
  ownTypeCode: 'PRODUCTION',
  linkedWarehouseId: null,
  free: [free(64, 1000)],
  freeFails: false,
  requests: [],
  linesOf: {},
  listQueries: [],
  freeQueries: [],
  createReplies: [],
  cancelReplies: [],
  created: [],
  cancelled: [],
  ...over,
});

const listOf = (items: unknown[]) =>
  jsonResponse({
    items,
    page: { page: 1, size: 200, total: items.length, totalElements: items.length, totalPages: 1 },
    summary: {},
  });

const routesOf = (server: Server): StubRoute[] => {
  const get = (pathname: string, respond: (query: URLSearchParams) => Response): StubRoute => ({
    match: (req) => req.method === 'GET' && new URL(req.url).pathname === pathname,
    respond: (req) => respond(new URL(req.url).searchParams),
  });
  const warehouse = (warehouseId: number, warehouseCode: string, warehouseTypeCode: string) => ({
    warehouseId,
    warehouseCode,
    warehouseName: warehouseCode,
    warehouseTypeCode,
    plantId: 3,
    isActive: true,
    isDefect: false,
  });
  const balance = {
    groupBy: 'LOCATION',
    warehouseId: OWN,
    locationId: 5,
    locationCode: 'A-01',
    itemId: 31,
    itemCode: 'ABC-123',
    itemName: '고무 패킹',
    lotId: 4,
    lotNo: 'RM-1',
    ownershipTypeCode: 'OWN',
    onHandQty: 40,
    reservedQty: 0,
    pickedQty: 0,
    blockedQty: 0,
    inTransitQty: 0,
    availableQty: 40,
    uomId: 41,
  };
  const sentOf = async (req: Request): Promise<Sent> => ({
    path: new URL(req.url).pathname,
    key: req.headers.get('Idempotency-Key'),
    worker: req.headers.get('X-Worker-No'),
    body: await req.clone().json(),
  });

  return [
    get('/mdm/terminals/55', () =>
      jsonResponse({ terminalId: 55, warehouseId: OWN, warehouseName: 'WH22' }),
    ),
    get('/mdm/locations', () => listOf([])),
    get('/mdm/warehouses', () =>
      listOf([
        {
          ...warehouse(OWN, 'WH22', server.ownTypeCode),
          replenishSourceWarehouseId: server.linkedWarehouseId,
        },
        warehouse(63, 'WH31', 'MATERIAL'),
        warehouse(64, 'WH32', 'MATERIAL'),
      ]),
    ),
    get('/mdm/uoms', () => listOf([{ uomId: 41, uomCode: 'EA' }])),
    get('/mdm/code-values', () => listOf([])),
    get('/inventory/balances', (query) => {
      const elsewhere = { ...balance, warehouseId: 64, locationId: 6, lotId: 5 };
      const asked = query.get('warehouseId');

      return listOf(
        [balance, elsewhere].filter((row) => asked === null || String(row.warehouseId) === asked),
      );
    }),
    get('/logistics/material-issue-requests/free-stock', (query) => {
      server.freeQueries.push(query);
      return server.freeFails
        ? jsonResponse({ message: '오류' }, { status: 500 })
        : jsonResponse({ items: server.free });
    }),
    get('/logistics/material-issue-requests', (query) => {
      server.listQueries.push(query);
      return listOf(server.requests);
    }),
    ...Object.entries(server.linesOf).map(([id, lines]) =>
      get(`/logistics/material-issue-requests/${id}`, () =>
        jsonResponse({ materialIssueRequest: issueRequest(Number(id)), lines }),
      ),
    ),
    {
      match: (req) =>
        req.method === 'POST' && new URL(req.url).pathname === '/logistics/replenishment-requests',
      respond: async (req) => {
        const sent = await sentOf(req);
        server.created.push(sent);
        const reply = server.createReplies.shift();
        if (reply !== undefined) return reply();
        const { requestedQty } = (sent.body as { lines: [{ requestedQty: number }] }).lines[0];
        const made = issueRequest(9, {
          qtySummary: { requestedQty, issuedQty: 0, closedQty: 0, uomCode: 'EA' },
        });
        server.requests = [made];
        return jsonResponse({ requests: [made], skippedLines: [] }, { status: 201 });
      },
    },
    {
      match: (req) => req.method === 'POST' && new URL(req.url).pathname.endsWith(':cancel'),
      respond: async (req) => {
        server.cancelled.push(await sentOf(req));
        const reply = server.cancelReplies.shift();
        if (reply !== undefined) return reply();
        server.requests = [];
        return jsonResponse({ materialIssueRequest: issueRequest(9), lines: [] });
      },
    },
  ];
};

const openItem = async (server: Server) => {
  const user = userEvent.setup();
  renderWithProviders(<SignedIn />, { fetch: createStubFetch(routesOf(server)) });
  await user.click(await screen.findByRole('button', { name: /ABC-123.*LOT 보기/ }));
  await screen.findByRole('region', { name: '이 창고 LOT' });
  return user;
};

const requestButton = () => screen.findByRole('button', { name: '자재 요청' });

const openPanel = async (server: Server) => {
  const user = await openItem(server);
  await user.click(await requestButton());
  await screen.findByRole('textbox', { name: '요청 수량' });
  return user;
};

const enter = async (user: ReturnType<typeof userEvent.setup>, qty: string) => {
  const field = screen.getByRole('textbox', { name: '요청 수량' });
  await user.clear(field);
  await user.type(field, qty);
};

const submit = async (user: ReturnType<typeof userEvent.setup>) => {
  await waitFor(async () => {
    expect(await requestButton()).toBeEnabled();
  });
  await user.click(await requestButton());
};

const ongoing = () => screen.getByRole('region', { name: '진행 중인 요청' });

beforeEach(() => {
  token.value = `x.${btoa(JSON.stringify({ sub: '55' })).replaceAll('=', '')}.y`;
});

afterEach(() => {
  token.value = null;
});

describe('PDA 자재 요청', () => {
  it('보낼 수 있는 양을 보고 수량을 넣어 요청하면 보내는 창고와 요청이 보인다', async () => {
    const server = newServer({ free: [free(63, 200), free(64, 1000)] });
    const user = await openPanel(server);

    const stock = screen.getByRole('region', { name: '자재 창고에서 보낼 수 있는 양' });
    await waitFor(() => {
      expect(
        within(stock)
          .getAllByRole('listitem')
          .map((row) => row.textContent),
      ).toEqual(['WH321,000 EA', 'WH31200 EA']);
    });
    expect(server.freeQueries[0]?.get('warehouseIds')).toBe('63,64');
    expect(server.freeQueries[0]?.get('itemIds')).toBe('31');
    expect(await requestButton()).toBeDisabled();

    await enter(user, '300');
    await submit(user);

    expect(await screen.findByText('WH32에 300 EA 요청했습니다')).toBeInTheDocument();
    expect(server.created).toHaveLength(1);
    expect(server.created[0]).toMatchObject({
      worker: ME.workerNo,
      body: {
        productionWarehouseId: OWN,
        businessDate: plantToday(),
        lines: [{ itemId: 31, requestedQty: 300 }],
      },
    });
    expect(server.created[0]?.key).toBeTruthy();
    expect(await within(ongoing()).findByText('피킹 대기')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: '요청 수량' })).toHaveValue('');
  });

  it('진행 중인 요청은 이 창고로 오는 보충 요청과 이 품목으로만 묻는다', async () => {
    const server = newServer();
    await openPanel(server);
    await waitFor(() => {
      expect(server.listQueries.length).toBeGreaterThan(0);
    });

    expect(Object.fromEntries(server.listQueries[0] ?? [])).toEqual({
      requestTypeCode: 'REPLENISHMENT',
      destinationWarehouseId: String(OWN),
      itemId: '31',
      replenishmentStatus: 'DISPATCHED,IN_PROGRESS,COMPLETED',
      page: '1',
      size: '50',
    });
  });

  it('자재 창고 기기에는 자재 요청 버튼이 없다', async () => {
    await openItem(newServer({ ownTypeCode: 'MATERIAL' }));
    expect(await screen.findByText('WH32')).toBeInTheDocument();

    expect(screen.queryByRole('button', { name: '자재 요청' })).not.toBeInTheDocument();
  });

  it('보낼 수 있는 양보다 많이 넣으면 미리 알리고 실제로 요청된 양을 보인다', async () => {
    const server = newServer({
      free: [free(64, 300)],
      createReplies: [
        () =>
          jsonResponse(
            { requests: [issueRequest(9, { shortageQtyTotal: 200 })], skippedLines: [] },
            { status: 201 },
          ),
      ],
    });
    const user = await openPanel(server);
    await enter(user, '500');

    expect(await screen.findByText('300 EA까지만 요청됩니다')).toBeInTheDocument();
    await submit(user);

    expect(await screen.findByText('WH32에 300 EA 요청했습니다')).toBeInTheDocument();
    expect(
      screen.getByText('보낼 수 있는 양까지만 요청했습니다. 입력한 수량 500 EA'),
    ).toBeInTheDocument();
  });

  it('포장 단위에 맞춰 늘어난 수량을 알린다', async () => {
    const server = newServer({
      createReplies: [
        () => jsonResponse({ requests: [issueRequest(9)], skippedLines: [] }, { status: 201 }),
      ],
    });
    const user = await openPanel(server);
    await enter(user, '250');
    await submit(user);

    expect(
      await screen.findByText('포장 단위에 맞춰 늘렸습니다. 입력한 수량 250 EA'),
    ).toBeInTheDocument();
  });

  it('자재 창고에 보낼 재고가 없으면 요청할 수 없다', async () => {
    const user = await openPanel(newServer({ free: [] }));
    await enter(user, '10');

    expect((await screen.findAllByText('자재 창고에서 보낼 수 있는 재고가 없습니다')).length).toBe(
      2,
    );
    expect(await requestButton()).toBeDisabled();
  });

  it('연결된 자재 창고에 재고가 없으면 다른 자재 창고를 묻지 않고 그 창고에 없다고 알린다', async () => {
    const server = newServer({ linkedWarehouseId: 64, free: [free(64, 0)] });
    const user = await openPanel(server);
    await enter(user, '10');

    expect((await screen.findAllByText('WH32에서 보낼 수 있는 재고가 없습니다')).length).toBe(2);
    expect(await requestButton()).toBeDisabled();
    expect(server.freeQueries.map((query) => query.get('warehouseIds'))).toEqual(['64']);
  });

  it('보낼 수 있는 양을 확인하지 못하면 요청을 막고 다시 조회하게 한다', async () => {
    const server = newServer({ freeFails: true });
    const user = await openPanel(server);
    await enter(user, '10');
    const retry = await screen.findByRole('button', { name: '다시 조회' }, { timeout: 5000 });
    expect(await requestButton()).toBeDisabled();
    expect(screen.getByText('보낼 수 있는 양을 확인해야 요청할 수 있습니다')).toBeInTheDocument();
    expect(
      screen.queryByText('자재 창고에서 보낼 수 있는 재고가 없습니다'),
    ).not.toBeInTheDocument();

    server.freeFails = false;
    await user.click(retry);
    await submit(user);

    expect(await screen.findByText('WH32에 10 EA 요청했습니다')).toBeInTheDocument();
  });

  it('응답이 끊긴 뒤 다시 누르면 같은 멱등키로 보내고, 수량을 바꾸면 새로 보낸다', async () => {
    const lost = () => Promise.reject(new TypeError('Failed to fetch'));
    const server = newServer({ createReplies: [lost, lost] });
    const user = await openPanel(server);
    await enter(user, '300');
    await submit(user);
    expect(
      await screen.findByText('요청되었는지 확인하지 못했습니다. 연결한 뒤 다시 눌러 주세요.'),
    ).toBeInTheDocument();
    await submit(user);
    await waitFor(() => {
      expect(server.created).toHaveLength(2);
    });
    await enter(user, '400');
    await submit(user);
    await screen.findByText('WH32에 400 EA 요청했습니다');

    const [first, second, third] = server.created.map((sent) => sent.key);
    expect(second).toBe(first);
    expect(third).not.toBe(first);
  });

  it('거절되면 사유를 보이고 다음에는 새 멱등키로 보낸다', async () => {
    const message = '자재 창고에 보낼 수 있는 남은 수량이 없습니다.';
    const server = newServer({
      createReplies: [
        () =>
          jsonResponse(
            {
              errors: [{ scope: 'screen', code: 'PLANNED_STOCK_CONFLICT', message }],
              plannedStockConflicts: [],
            },
            { status: 409 },
          ),
      ],
    });
    const user = await openPanel(server);
    await enter(user, '300');
    await submit(user);
    expect(await screen.findByText(message)).toBeInTheDocument();
    await submit(user);
    await screen.findByText('WH32에 300 EA 요청했습니다');

    expect(server.created[1]?.key).not.toBe(server.created[0]?.key);
  });
});

describe('PDA 자재 요청 취소', () => {
  it('피킹 전 직접 요청을 확인한 뒤 취소한다', async () => {
    const server = newServer({ requests: [issueRequest(9)] });
    const user = await openPanel(server);
    await user.click(await within(ongoing()).findByRole('button', { name: /300 EA 요청 취소/ }));

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('300 EA');
    expect(dialog).toHaveTextContent(ME.workerName);
    expect(server.cancelled).toHaveLength(0);
    await user.click(within(dialog).getByRole('button', { name: '요청 취소' }));

    expect(await screen.findByText('요청을 취소했습니다')).toBeInTheDocument();
    expect(server.cancelled).toHaveLength(1);
    expect(server.cancelled[0]).toMatchObject({
      path: '/logistics/material-issue-requests/9:cancel',
      worker: ME.workerNo,
      body: { versionNo: 4 },
    });
    expect(await within(ongoing()).findByText('진행 중인 요청이 없습니다')).toBeInTheDocument();
  });

  it('자동 보충과 피킹이 시작된 요청에는 취소가 없고, 다 받은 요청은 보이지 않는다', async () => {
    const server = newServer({
      requests: [
        issueRequest(1, { replenishmentOriginCode: 'AUTO', requestedWorkerName: null }),
        issueRequest(2, { replenishmentStatus: 'IN_PROGRESS' }),
        issueRequest(3, {
          replenishmentStatus: 'COMPLETED',
          receiptSummary: { issuedCount: 1, receivedCount: 0 },
        }),
        issueRequest(4, {
          replenishmentStatus: 'COMPLETED',
          receiptSummary: { issuedCount: 1, receivedCount: 1 },
        }),
      ],
    });
    await openPanel(server);

    expect(await within(ongoing()).findByText('자동')).toBeInTheDocument();
    expect(within(ongoing()).getByText('피킹 중')).toBeInTheDocument();
    expect(within(ongoing()).getByText('도착 대기')).toBeInTheDocument();
    expect(within(ongoing()).getAllByRole('row')).toHaveLength(4);
    expect(within(ongoing()).queryByRole('button')).not.toBeInTheDocument();
  });

  it('품목이 여럿인 요청은 이 품목의 수량을 보이고, 모두 취소된다고 알린다', async () => {
    const server = newServer({
      requests: [issueRequest(9, { lineCount: 2, qtySummary: null, requestedWorkerName: null })],
      linesOf: {
        9: [
          { materialIssueRequestLineId: 1, itemId: 31, requestedQty: 120, uomId: 41 },
          { materialIssueRequestLineId: 2, itemId: 32, requestedQty: 7, uomId: 41 },
        ],
      },
    });
    const user = await openPanel(server);
    await user.click(await within(ongoing()).findByRole('button', { name: /120 EA 요청 취소/ }));

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('관리웹');
    expect(dialog).toHaveTextContent('이 요청에 담긴 품목 2가지가 모두 취소됩니다.');
  });

  it('피킹이 시작되어 거절되면 사유를 보이고 목록을 다시 읽는다', async () => {
    const message = '자재 창고가 피킹을 시작한 요청은 취소할 수 없습니다.';
    const server = newServer({ requests: [issueRequest(9)] });
    server.cancelReplies.push(() => {
      server.requests = [issueRequest(9, { replenishmentStatus: 'IN_PROGRESS' })];
      return jsonResponse(
        { errors: [{ scope: 'screen', code: 'STATE_LOCKED', message }] },
        { status: 409 },
      );
    });
    const user = await openPanel(server);
    await user.click(await within(ongoing()).findByRole('button', { name: /요청 취소/ }));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: '요청 취소' }),
    );

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(await within(ongoing()).findByText('피킹 중')).toBeInTheDocument();
  });

  it('취소 응답이 끊긴 뒤 다시 취소하면 같은 멱등키로 보낸다', async () => {
    const server = newServer({
      requests: [issueRequest(9)],
      cancelReplies: [() => Promise.reject(new TypeError('Failed to fetch'))],
    });
    const user = await openPanel(server);
    const cancelOnce = async () => {
      await user.click(await within(ongoing()).findByRole('button', { name: /요청 취소/ }));
      await user.click(
        within(await screen.findByRole('dialog')).getByRole('button', { name: '요청 취소' }),
      );
    };
    await cancelOnce();
    expect(
      await screen.findByText('취소되었는지 확인하지 못했습니다. 연결한 뒤 다시 확인해 주세요.'),
    ).toBeInTheDocument();
    await cancelOnce();
    await screen.findByText('요청을 취소했습니다');

    expect(server.cancelled[1]?.key).toBe(server.cancelled[0]?.key);
  });

  it('뒤로 가기는 숫자판을 먼저 닫고, 다음에 품목 화면으로 돌아간다', async () => {
    const user = await openPanel(newServer());
    await user.click(screen.getByRole('button', { name: '숫자판 열기' }));
    expect(document.documentElement).toHaveAttribute('data-docked-pad');

    act(() => {
      runBackStep();
    });
    expect(document.documentElement).not.toHaveAttribute('data-docked-pad');
    expect(screen.getByRole('textbox', { name: '요청 수량' })).toBeInTheDocument();

    act(() => {
      runBackStep();
    });
    expect(await screen.findByRole('region', { name: '이 창고 LOT' })).toBeInTheDocument();
  });
});
