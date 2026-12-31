import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { runBackStep } from '../../../patterns/back-step';
import { useWorkerSession } from '../../../patterns/worker-session';
import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
  itemTextsRoute,
} from '../../../test/api-harness';
import { StockInquiryScreen } from '../screen';

vi.mock('../../../patterns/error-tone', () => ({ playErrorTone: () => undefined }));

const token = vi.hoisted(() => ({ value: null as string | null }));
vi.mock('../../../patterns/device-token', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../../patterns/device-token')>();

  return { ...original, currentDeviceToken: () => token.value ?? original.currentDeviceToken() };
});

const LOT_NO = 'RM-1001-0001';
const ME = { workerNo: '100027', workerName: '홍길동' };

const SignedIn = () => {
  const { signIn } = useWorkerSession();

  useEffect(() => {
    signIn(ME);
  }, [signIn]);

  return (
    <MemoryRouter>
      <StockInquiryScreen />
    </MemoryRouter>
  );
};

interface Server {
  warehouseId: number | null;
  stockWarehouseId: number;
  statusCode: string;
  versionNo: number;
  holds: Record<string, unknown>[];
  holdReplies: ((request: Request) => Response | Promise<Response>)[];
  cancelReplies: ((request: Request) => Response | Promise<Response>)[];
  holdRequests: { key: string | null; worker: string | null; body: unknown }[];
  cancelRequests: { path: string; key: string | null; worker: string | null; body: string }[];
}

const newServer = (over: Partial<Server> = {}): Server => ({
  warehouseId: 21,
  stockWarehouseId: 21,
  statusCode: 'NORMAL',
  versionNo: 7,
  holds: [],
  holdReplies: [],
  cancelReplies: [],
  holdRequests: [],
  cancelRequests: [],
  ...over,
});

const myHold = (over: Record<string, unknown> = {}) => ({
  lotHoldId: 71,
  lotId: 4,
  reasonCode: 'DAMAGED',
  statusCode: 'HELD',
  releaseCondition: '품질 판정 후 해제',
  heldAt: '2026-12-25T03:20:00Z',
  heldWorkerNo: ME.workerNo,
  heldWorkerName: ME.workerName,
  ...over,
});

const page = (total: number) => ({
  page: 1,
  size: 200,
  total,
  totalElements: total,
  totalPages: 1,
});
const listOf = (items: unknown[]) => jsonResponse({ items, page: page(items.length), summary: {} });

const routesOf = (server: Server): StubRoute[] => {
  const get = (pathname: string, respond: () => Response): StubRoute => ({
    match: (req) => req.method === 'GET' && new URL(req.url).pathname === pathname,
    respond,
  });
  const lot = () => ({
    lotId: 4,
    lotNo: LOT_NO,
    itemId: 31,
    lotTypeCode: 'MATERIAL',
    plantId: 1,
    initialQty: 120,
    uomId: 41,
    sourceTypeCode: 'RECEIPT',
    sourceId: 1,
    statusCode: server.statusCode,
  });
  const balance = () => ({
    groupBy: 'LOCATION',
    warehouseId: server.stockWarehouseId,
    warehouseName: '자재창고',
    locationId: 5,
    locationCode: 'A-01',
    locationName: 'A-01',
    itemId: 31,
    itemCode: 'ABC-123',
    itemName: '고무 패킹',
    lotId: 4,
    lotNo: LOT_NO,
    ownershipTypeCode: 'OWN',
    onHandQty: 1200,
    reservedQty: 0,
    pickedQty: 0,
    blockedQty: 0,
    inTransitQty: 0,
    availableQty: 1200,
    uomId: 41,
  });

  return [
    get('/mdm/terminals/55', () =>
      jsonResponse({ terminalId: 55, warehouseId: server.warehouseId, warehouseName: '자재창고' }),
    ),
    get('/mdm/locations', () => listOf([])),
    get('/mdm/items', () => listOf([])),
    itemTextsRoute(() => ({ itemCode: 'ABC-123', itemName: '고무 패킹' })),
    get('/mdm/warehouses', () => listOf([])),
    get(`/mdm/warehouses/${String(server.stockWarehouseId)}`, () =>
      jsonResponse({ warehouse: { warehouseName: '자재창고' } }),
    ),
    get('/mdm/uoms', () => listOf([{ uomId: 41, uomCode: 'EA' }])),
    get('/mdm/code-values', () =>
      listOf(
        [
          ['INCOMING_INSPECTION_WAIT', '수입검사 대기'],
          ['APPEARANCE_ABNORMAL', '외관 이상'],
          ['DAMAGED', '파손'],
          ['WRONG_ITEM', '오품'],
          ['OTHER', '기타'],
        ].map(([code, codeName], index) => ({
          code,
          codeName,
          displayOrder: index,
          isActive: true,
        })),
      ),
    ),
    get('/trace/lots', () => listOf([lot()])),
    get('/trace/lots/4', () =>
      jsonResponse({ lot: lot() }, { headers: { ETag: `"${String(server.versionNo)}"` } }),
    ),
    get('/trace/lots/4/holds', () => jsonResponse({ items: server.holds })),
    get('/inventory/balances', () => listOf([balance()])),
    {
      match: (req) => req.method === 'POST' && new URL(req.url).pathname === '/quality/lot-holds',
      respond: async (req) => {
        server.holdRequests.push({
          key: req.headers.get('Idempotency-Key'),
          worker: req.headers.get('X-Worker-No'),
          body: await req.clone().json(),
        });
        const reply = server.holdReplies.shift();
        if (reply !== undefined) return reply(req);
        server.holds = [myHold()];
        return jsonResponse(server.holds, { status: 201 });
      },
    },
    {
      match: (req) => req.method === 'POST' && new URL(req.url).pathname.endsWith(':cancel'),
      respond: async (req) => {
        server.cancelRequests.push({
          path: new URL(req.url).pathname,
          key: req.headers.get('Idempotency-Key'),
          worker: req.headers.get('X-Worker-No'),
          body: await req.clone().text(),
        });
        const reply = server.cancelReplies.shift();
        if (reply !== undefined) return reply(req);
        const [closed] = server.holds;
        server.holds = [];
        return jsonResponse({ ...closed, releasedAt: '2026-12-25T04:00:00Z' });
      },
    },
  ];
};

const openLot = async (server: Server) => {
  const user = userEvent.setup();
  renderWithProviders(<SignedIn />, { fetch: createStubFetch(routesOf(server)) });
  await user.type(screen.getByLabelText('LOT 또는 위치 라벨 스캔'), `${LOT_NO}{Enter}`);
  await screen.findByRole('list', { name: '위치' });
  return user;
};

const openPanel = async (server: Server) => {
  const user = await openLot(server);
  await user.click(await screen.findByRole('button', { name: '이 LOT 보류' }));
  await screen.findByRole('button', { name: '파손' });
  return user;
};

const submit = () => screen.getByRole('button', { name: '보류' });

beforeEach(() => {
  token.value = `x.${btoa(JSON.stringify({ sub: '55' })).replaceAll('=', '')}.y`;
});

afterEach(() => {
  token.value = null;
});

describe('PDA 자재 보류', () => {
  it('사유를 고르면 LOT 전체를 보류하고, 돌아온 화면에 사유와 보류한 사람을 보인다', async () => {
    const server = newServer();
    const user = await openPanel(server);

    expect(screen.getByText('LOT 전체 1,200 EA')).toBeInTheDocument();
    expect(submit()).toBeDisabled();

    await user.click(screen.getByRole('button', { name: '파손' }));
    await user.click(submit());

    const banner = await screen.findByRole('alert');
    expect(banner).toHaveTextContent('보류 중');
    await waitFor(() => {
      expect(banner).toHaveTextContent('사유: 파손');
    });
    expect(banner).toHaveTextContent('보류한 사람: 홍길동');
    expect(server.holdRequests).toEqual([
      {
        key: expect.any(String) as string,
        worker: '100027',
        body: {
          lots: [{ lotId: 4, versionNo: 7 }],
          reasonCode: 'DAMAGED',
          targetLotStatusCode: 'INSPECTION_PENDING',
          releaseCondition: '품질 판정 후 해제',
        },
      },
    ]);
    expect(screen.queryByRole('button', { name: '이 LOT 보류' })).not.toBeInTheDocument();
  });

  it('기타 사유는 메모를 적어야 보류할 수 있다', async () => {
    const server = newServer();
    const user = await openPanel(server);

    await user.click(screen.getByRole('button', { name: '기타' }));
    expect(submit()).toBeDisabled();

    await user.type(screen.getByRole('textbox', { name: '메모' }), ' 박스가 젖어 있음 ');
    await user.click(submit());

    await waitFor(() => {
      expect(server.holdRequests).toHaveLength(1);
    });
    expect(server.holdRequests[0]?.body).toMatchObject({
      reasonCode: 'OTHER',
      remarks: '박스가 젖어 있음',
    });
  });

  it('결과를 받지 못하고 다시 누르면 같은 요청을 그대로 다시 보낸다', async () => {
    const server = newServer({
      holdReplies: [() => jsonResponse({ message: '' }, { status: 502 })],
    });
    const user = await openPanel(server);

    await user.click(screen.getByRole('button', { name: '파손' }));
    await user.click(submit());
    await screen.findByText(/보류되었는지 확인하지 못했습니다/u);

    server.versionNo = 8;
    await user.click(submit());
    await screen.findByText('보류 중');

    expect(server.holdRequests).toHaveLength(2);
    expect(server.holdRequests[1]).toEqual(server.holdRequests[0]);
  });

  it('LOT 정보가 바뀌어 거절되면 다시 누를 때 새 버전과 새 키로 보낸다', async () => {
    const server = newServer({
      holdReplies: [
        () =>
          jsonResponse(
            { conflictCause: 'user', code: 'VERSION_CONFLICT', message: '바뀜' },
            { status: 409 },
          ),
      ],
    });
    const user = await openPanel(server);

    await user.click(screen.getByRole('button', { name: '파손' }));
    await user.click(submit());
    await screen.findByText(/LOT 정보가 바뀌었습니다/u);

    server.versionNo = 9;
    await user.click(submit());
    await screen.findByText('보류 중');

    expect(server.holdRequests[1]?.body).toMatchObject({ lots: [{ lotId: 4, versionNo: 9 }] });
    expect(server.holdRequests[1]?.key).not.toBe(server.holdRequests[0]?.key);
  });

  it('그사이 다른 사람이 보류했으면 알리고, 돌아가면 그 보류를 보인다', async () => {
    const server = newServer();
    server.holdReplies.push(() => {
      server.holds = [myHold({ heldWorkerNo: '100030', heldWorkerName: '김철수' })];
      return jsonResponse(
        { conflictCause: 'user', code: 'DUPLICATE_HOLD', message: '열린 보류' },
        { status: 409 },
      );
    });
    const user = await openPanel(server);

    await user.click(screen.getByRole('button', { name: '파손' }));
    await user.click(submit());

    await screen.findByText('이미 보류 중인 LOT입니다');
    expect(submit()).toBeDisabled();

    act(() => {
      runBackStep();
    });

    expect(await screen.findByText(/보류한 사람: 김철수/u)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '보류 취소' })).not.toBeInTheDocument();
  });

  it.each([
    ['다른 창고에 있는 LOT', { stockWarehouseId: 31 }],
    ['창고가 지정되지 않은 기기', { warehouseId: null }],
    ['불량 LOT', { statusCode: 'DEFECTIVE' }],
    ['이미 보류 중인 LOT', { holds: [myHold({ heldWorkerNo: null })] }],
  ])('%s 은 보류 버튼을 보이지 않는다', async (_, over) => {
    await openLot(newServer(over));

    await waitFor(() => {
      expect(screen.queryByText('보류 여부를 확인하는 중입니다')).not.toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: '이 LOT 보류' })).not.toBeInTheDocument();
  });
});

describe('PDA 보류 취소', () => {
  it('내가 건 보류는 확인한 뒤 취소하고, 다시 보류할 수 있게 돌아간다', async () => {
    const server = newServer({ statusCode: 'INSPECTION_PENDING', holds: [myHold()] });
    const user = await openLot(server);

    await user.click(await screen.findByRole('button', { name: '보류 취소' }));
    expect(server.cancelRequests).toHaveLength(0);

    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: '보류 취소' }));

    expect(await screen.findByText('보류를 취소했습니다')).toBeInTheDocument();
    expect(screen.queryByText('보류 중')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '이 LOT 보류' })).toBeInTheDocument();
    expect(server.cancelRequests).toEqual([
      {
        path: '/quality/lot-holds/71:cancel',
        key: expect.any(String) as string,
        worker: '100027',
        body: '',
      },
    ]);
  });

  it('취소할 수 없으면 서버가 알려 준 이유를 보이고 보류를 그대로 둔다', async () => {
    const server = newServer({
      holds: [myHold()],
      cancelReplies: [
        () =>
          jsonResponse(
            {
              errors: [
                { scope: 'screen', code: 'STATE_LOCKED', message: '품질 담당자에게 알리세요.' },
              ],
            },
            { status: 400 },
          ),
      ],
    });
    const user = await openLot(server);

    await user.click(await screen.findByRole('button', { name: '보류 취소' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: '보류 취소' }));

    expect(await screen.findByText('품질 담당자에게 알리세요.')).toBeInTheDocument();
    expect(screen.getByText('보류 중')).toBeInTheDocument();
  });
});
