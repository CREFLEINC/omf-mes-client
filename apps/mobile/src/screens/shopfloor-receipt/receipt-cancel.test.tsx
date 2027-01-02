import { messages } from '@omf-mes/i18n';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, type ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { runBackStep } from '../../patterns/back-step';
import { dayBefore } from '../../patterns/day-stepper';
import { plantToday } from '../../patterns/plant-time';
import { useWorkerSession } from '../../patterns/worker-session';
import {
  createStubFetch,
  createTestQueryClient,
  jsonResponse,
  renderWithProviders,
  itemTextsResponse,
} from '../../test/api-harness';
import { answerReceiptLookup } from './lookup-stub';
import { waitingIssueKeys } from './queries';
import { ShopfloorReceiptScreen } from './screen';

const r = messages.shopfloorReceipt;
const t = r.receiptCancel;
const h = messages.shopfloorReceipt.requestHistory;
const { filters } = messages.materialPicking.issueCancel;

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
const ISSUE_NO = 'GI-20261225-0001';
const STAGING = 'PUTAWAY_STAGING';

type Answer =
  | 'lostBeforeSaving'
  | 'lostAfterSaving'
  | 'changedByOther'
  | { code: string; message: string; alreadyCancelled?: boolean };

interface Options {
  requests?: Record<string, unknown>[];
  items?: unknown[];
  warehouseId?: number | null;
  warehouseTypeCode?: string;
  destinationRole?: string | null;
  receivedQty?: number;
  answers?: Answer[];
  receivedAt?: string;
  cancelled?: boolean;
  olderCount?: number;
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
  const listQueries: Record<string, string>[] = [];
  const requestQueries: Record<string, string>[] = [];
  const answers = [...(options.answers ?? [])];
  const receivedQty = options.receivedQty ?? 200;
  const server = { cancelled: options.cancelled ?? false, versionNo: 1 };
  const queryClient = createTestQueryClient();
  const pageOf = (items: unknown[]) => ({
    items,
    page: { page: 1, size: 200, total: items.length },
  });
  const receipt = () => ({
    shopfloorReceiptId: 900,
    shopfloorReceiptNo: 'SR-1',
    goodsIssueId: 500,
    goodsIssueNo: ISSUE_NO,
    workOrderId: null,
    destinationLocationId: 42,
    receivedAt: options.receivedAt ?? `${plantToday()}T02:00:00Z`,
    statusCode: server.cancelled ? 'CANCELLED' : 'REGISTERED',
    versionNo: server.versionNo,
    cancelledAt: server.cancelled ? '2027-01-02T02:10:00Z' : null,
    cancelledByName: server.cancelled ? '김창고' : null,
    cancelReason: server.cancelled ? '대차 착오' : null,
    lines: [
      {
        shopfloorReceiptLineId: 1,
        shopfloorReceiptId: 900,
        goodsIssueLineId: 1,
        itemId: 31,
        itemCode: 'ABC-123',
        itemName: '커버',
        lotId: 4,
        lotNo: 'LOT-4',
        issuedQty: 200,
        receivedQty,
        varianceQty: 200 - receivedQty,
        uomId: 9,
        varianceReasonCode: null,
      },
    ],
  });
  const issue = {
    goodsIssueId: 500,
    goodsIssueNo: ISSUE_NO,
    issueTypeCode: 'PRODUCTION',
    sourceDocumentTypeCode: 'PICKING_ORDER',
    sourceDocumentId: 7,
    sourceWarehouseId: 5,
    destinationTypeCode: 'LOCATION',
    destinationId: 42,
    issuedAt: '2026-12-25T01:00:00Z',
    statusCode: 'POSTED',
    destinationWarehouse: null,
    leadItem: { itemId: 31, itemCode: 'ABC-123', itemName: '커버' },
    itemCount: 1,
    lotCount: 1,
    issueRequestNo: null,
    workOrderNo: null,
    demandWorkOrders: [
      {
        workOrderId: 70,
        workOrderNo: 'WO-70',
        productionLine: { productionLineId: 7, lineCode: 'L-7', lineName: '사출 7호기' },
      },
    ],
  };
  const older = Array.from({ length: options.olderCount ?? 0 }, (_, index) => ({
    ...receipt(),
    shopfloorReceiptId: index + 1,
    goodsIssueId: index + 1000,
    receivedAt: `${dayBefore(plantToday(), 30)}T02:00:00Z`,
  }));

  const cancel = (request: Request, body: { versionNo: number }): Response => {
    cancels.push(request);
    const answer = answers.shift();

    if (answer === 'lostBeforeSaving') throw new TypeError('Failed to fetch');
    if (answer === 'changedByOther') server.versionNo += 1;
    if (typeof answer === 'object') {
      server.cancelled = answer.alreadyCancelled ?? false;
      return jsonResponse(
        { errors: [{ scope: 'screen', code: answer.code, message: answer.message }] },
        { status: 409 },
      );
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

    server.cancelled = true;
    server.versionNo += 1;
    if (answer === 'lostAfterSaving') throw new TypeError('Failed to fetch');

    return jsonResponse({ shopfloorReceipt: receipt(), lines: receipt().lines });
  };

  const respond = async (request: Request): Promise<Response> => {
    const { pathname, searchParams } = new URL(request.url);

    if (pathname === '/logistics/shopfloor-receipts/900:cancel') {
      return cancel(request.clone(), (await request.json()) as { versionNo: number });
    }
    if (pathname === '/logistics/shopfloor-receipts') {
      listQueries.push(Object.fromEntries(searchParams));
      const all = [receipt(), ...older];
      const page = Number(searchParams.get('page'));
      const size = Number(searchParams.get('size'));
      return jsonResponse({
        items: all.slice((page - 1) * size, page * size),
        page: { page, size, total: all.length },
      });
    }
    if (pathname === '/logistics/goods-issues') {
      const waiting = searchParams.has('awaitingShopfloorReceiptOnly');
      const partial = searchParams.has('partiallyReceivedOnly');
      return jsonResponse(pageOf(partial || (waiting && !server.cancelled) ? [] : [issue]));
    }
    if (pathname === '/logistics/goods-issues/500/lines') {
      const received = server.cancelled ? 0 : receivedQty;
      return jsonResponse(
        pageOf([
          {
            goodsIssueLineId: 1,
            goodsIssueId: 500,
            lineNo: 1,
            itemId: 31,
            lotId: 4,
            issueQty: 200,
            receivedQty: received,
            remainingQty: 200 - received,
            uomId: 9,
          },
        ]),
      );
    }
    if (pathname === '/logistics/picking-orders' && searchParams.has('shopfloorReceivedFrom')) {
      requestQueries.push(Object.fromEntries(searchParams));
      return jsonResponse(pageOf(options.requests ?? []));
    }
    if (pathname === '/logistics/picking-orders/7' && options.items !== undefined) {
      return jsonResponse({ pickingOrder: options.requests?.[0], lines: [], items: options.items });
    }
    if (pathname === '/logistics/picking-orders/7') {
      return jsonResponse({
        pickingOrder: {
          pickingOrderId: 7,
          sourceDocumentTypeCode: 'MATERIAL_ISSUE_REQUEST',
          sourceDocumentId: 3,
        },
        lines: [],
      });
    }
    if (pathname === '/logistics/material-issue-requests/3') {
      return jsonResponse({
        materialIssueRequest: {
          materialIssueRequestId: 3,
          issueRequestNo: 'MIR-3',
          requestTypeCode: 'REPLENISHMENT',
          workOrderId: null,
          destinationLocationId: 42,
        },
        lines: [],
      });
    }
    if (pathname === '/mdm/locations/42') {
      return jsonResponse({
        location: {
          locationId: 42,
          warehouseId: WAREHOUSE_ID,
          locationCode: 'L-42',
          locationName: '도착 위치',
          aliasName: null,
          systemRoleCode: options.destinationRole ?? null,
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
            warehouseCode: 'WH-A',
            warehouseName: '생산창고 A',
            warehouseTypeCode: options.warehouseTypeCode ?? 'PRODUCTION',
            isActive: true,
          },
        ]),
      );
    }
    if (pathname === '/mdm/terminals/9001') {
      return jsonResponse({
        terminalId: 9001,
        terminalCode: 'PDA-1',
        warehouseName: options.warehouseId === null ? null : '생산창고 A',
        warehouseId: options.warehouseId === undefined ? WAREHOUSE_ID : options.warehouseId,
      });
    }
    return jsonResponse(pageOf([]));
  };

  renderWithProviders(
    <MemoryRouter>
      <SignedIn>
        <ShopfloorReceiptScreen />
      </SignedIn>
    </MemoryRouter>,
    { fetch: answerReceiptLookup(createStubFetch([{ match: () => true, respond }])), queryClient },
  );

  return { cancels, listQueries, requestQueries, queryClient, server };
};

type User = ReturnType<typeof userEvent.setup>;

const scan = (code: string) => {
  const field = screen.getByLabelText(new RegExp(r.issue.scanLabel)) as HTMLInputElement;
  field.focus();
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, code);
  act(() => {
    field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' }));
  });
};

const openRequests = async (user: User) => {
  await user.click(await screen.findByRole('button', { name: t.open }));
};

const openList = async (user: User) => {
  await openRequests(user);
  await user.click(await screen.findByRole('radio', { name: h.views.item }));
};

const openDetail = async (user: User) => {
  await openList(user);
  await user.click(await screen.findByRole('button', { name: t.view(ISSUE_NO, 'ABC-123') }));
};

const openReceipt = async (user: User) => {
  await openDetail(user);
  await user.click(screen.getByRole('button', { name: t.more }));
  await user.click(await screen.findByRole('menuitem', { name: t.submit }));
};

const submit = async (user: User) => {
  await waitFor(() => expect(screen.getByRole('button', { name: t.submit })).toBeEnabled());
  await user.click(screen.getByRole('button', { name: t.submit }));
  const dialog = await screen.findByRole('dialog');
  await user.click(within(dialog).getByRole('button', { name: t.submit }));
};

const keysOf = (requests: Request[]) => requests.map((each) => each.headers.get('Idempotency-Key'));

beforeEach(() => {
  store.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('입고 이력 요청별 보기', () => {
  const request = (overrides: Record<string, unknown> = {}) => ({
    pickingOrderId: 7,
    pickingOrderNo: 'PK-7',
    issueRequestNo: 'MIR-7',
    statusCode: 'REGISTERED',
    itemCount: 646,
    issuedItemCount: 5,
    sentItemCount: 8,
    sentReceivedItemCount: 1,
    leadItem: { itemId: 31, itemCode: 'FS-540', itemName: '프린터' },
    planDate: '2026-12-31',
    toWarehouse: { warehouseId: WAREHOUSE_ID, warehouseCode: 'S530', warehouseName: '생산' },
    demandWorkOrders: [
      {
        workOrderId: 70,
        workOrderNo: 'WO-70',
        productionLine: { productionLineId: 7, lineCode: 'L-7', lineName: '사출 7호기' },
      },
    ],
    ...overrides,
  });
  const item = (itemId: number, itemCode: string, qtys: number[]) => ({
    itemId,
    itemCode,
    itemName: itemCode,
    uomCode: 'EA',
    requestedQty: qtys[0],
    issuedQty: qtys[1],
    receivedQty: qtys[2],
    inTransitQty: qtys[3],
    pickedQty: 0,
    remainingQty: 0,
    locations: [],
  });
  const rowsOf = () =>
    screen
      .getAllByRole('row')
      .map((row) => row.textContent)
      .filter((text) => /^\d/.test(text));

  it('오늘 입고한 요청을 생산라인별로 묶고, 입고가 남은 요청을 먼저 보인다', async () => {
    const user = userEvent.setup();
    const done = {
      itemCount: 24,
      issuedItemCount: 24,
      sentItemCount: 24,
      sentReceivedItemCount: 24,
    };
    const { requestQueries, listQueries } = mount({
      requests: [
        request({ pickingOrderId: 8, planDate: '2026-12-30', ...done }),
        request(),
        request({
          pickingOrderId: 9,
          demandWorkOrders: [],
          itemCount: 10,
          issuedItemCount: 3,
          sentItemCount: 3,
          sentReceivedItemCount: 3,
        }),
      ],
    });
    await openRequests(user);

    expect(await screen.findByRole('heading', { name: h.count(3) })).toBeTruthy();
    expect(screen.getByText(h.missing(1))).toBeTruthy();
    expect(screen.getAllByRole('rowheader').map((each) => each.textContent)).toEqual([
      'S530 사출 7호기2건',
      'S530 생산라인 미지정1건',
    ]);
    const rows = rowsOf();
    expect(rows[0]).toContain('입고 7종 남음64681');
    expect(rows[1]).toContain('완료242424');
    expect(rows[2]).toContain('출고 7종 남음1033');
    expect(requestQueries[0]).toMatchObject({
      toWarehouseId: String(WAREHOUSE_ID),
      shopfloorReceivedFrom: plantToday(),
      shopfloorReceivedTo: plantToday(),
    });
    expect(requestQueries[0]).not.toHaveProperty('shopfloorReceiptWaiting');
    expect(listQueries).toHaveLength(0);
  });

  it('생산라인이 없는 묶음이라도 입고가 남았으면 맨 위에 둔다', async () => {
    const user = userEvent.setup();
    mount({
      requests: [
        request({ sentReceivedItemCount: 8 }),
        request({ pickingOrderId: 9, demandWorkOrders: [] }),
      ],
    });
    await openRequests(user);

    await screen.findByRole('heading', { name: h.count(2) });
    expect(screen.getAllByRole('rowheader').map((each) => each.textContent)).toEqual([
      'S530 생산라인 미지정1건',
      'S530 사출 7호기1건',
    ]);
  });

  it('요청을 누르면 입고가 빠진 품목을 맨 위에 두고, 출고 안 된 품목은 눌러야 보인다', async () => {
    const user = userEvent.setup();
    mount({
      requests: [request()],
      items: [
        item(1, 'DONE', [10, 10, 10, 0]),
        item(2, 'LOST', [10, 10, 8, 0]),
        item(3, 'UNSENT', [5, 0, 0, 0]),
        item(4, 'PARTIAL', [20, 8, 3, 5]),
      ],
    });
    await openRequests(user);
    await user.click(await screen.findByRole('button', { name: /^FS-540/ }));

    expect(await screen.findByRole('heading', { name: h.received(2, 3) })).toBeTruthy();
    expect(screen.getByText(h.states.notReceived(1))).toBeTruthy();
    expect(rowsOf().map((text) => /PARTIAL|DONE|LOST|UNSENT/.exec(text)?.[0])).toEqual([
      'PARTIAL',
      'DONE',
      'LOST',
    ]);
    expect(rowsOf()[0]).toContain('2083EA');

    await user.click(screen.getByRole('button', { name: h.unsentToggle(1, false) }));
    expect(rowsOf()).toHaveLength(4);
  });
});

describe('입고 이력', () => {
  it('이 창고의 최근 입고부터 읽고, 한 쪽이 모두 기간보다 이르면 더 읽지 않는다', async () => {
    const user = userEvent.setup();
    const { listQueries } = mount({ olderCount: 900 });
    await openList(user);

    expect(await screen.findByText(t.dayCount(1))).toBeInTheDocument();
    expect(listQueries.map(({ page }) => page)).toEqual(['1', '2']);
    expect(listQueries[0]).toMatchObject({ destinationWarehouseId: String(WAREHOUSE_ID) });
    expect(listQueries[0]).not.toHaveProperty('statusCode');
  });

  it('공장 날짜가 오늘이 아닌 입고는 오늘 이력에 넣지 않는다', async () => {
    const user = userEvent.setup();
    mount({ receivedAt: `${dayBefore(plantToday(), 1)}T16:59:00Z` });
    await openList(user);

    expect(await screen.findByText(t.dayNone)).toBeInTheDocument();
  });

  it('출고에서 찾은 생산라인으로 거른다', async () => {
    const user = userEvent.setup();
    mount();
    await openList(user);

    expect(await screen.findByRole('cell', { name: 'L-7' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: filters.openLine(filters.allLines) }));
    await user.click(await screen.findByRole('radio', { name: /사출 7호기/ }));
    expect(
      await screen.findByRole('button', { name: t.view(ISSUE_NO, 'ABC-123') }),
    ).toBeInTheDocument();
  });

  it('취소한 입고도 이력에 남고, 다시 취소할 수는 없다', async () => {
    const user = userEvent.setup();
    mount({ cancelled: true });
    await openDetail(user);

    const notice = screen.getByRole('region', { name: t.locked });
    expect(within(notice).getByText('01-02 09:10')).toBeInTheDocument();
    expect(within(notice).getByText('김창고')).toBeInTheDocument();
    expect(within(notice).getByText('대차 착오')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.more })).toBeNull();
  });
});

describe('창이 열린 채 뒤로 가기', () => {
  const back = () => {
    act(() => {
      runBackStep();
    });
  };

  it.each([/생산라인 선택/, /기간 선택/])('조회 창 %s 만 닫고 이력은 남긴다', async (name) => {
    const user = userEvent.setup();
    mount();
    await openList(user);
    await user.click(await screen.findByRole('button', { name }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    back();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await screen.findByRole('heading', { name: t.dayCount(1) })).toBeInTheDocument();
  });

  it('메뉴와 확인 창은 그 창만 닫는다', async () => {
    const user = userEvent.setup();
    mount();
    await openDetail(user);
    await user.click(screen.getByRole('button', { name: t.more }));
    back();
    expect(screen.queryByRole('menu')).toBeNull();
    expect(screen.getByRole('heading', { name: t.detail })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: t.more }));
    await user.click(await screen.findByRole('menuitem', { name: t.submit }));
    await user.click(screen.getByRole('button', { name: t.reasons.qty }));
    await user.click(screen.getByRole('button', { name: t.submit }));
    back();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('heading', { name: t.submit })).toBeInTheDocument();
  });
});

describe('입고 취소', () => {
  it('창고가 지정되지 않은 기기는 목록을 묻지 않는다', async () => {
    const user = userEvent.setup();
    const { listQueries } = mount({ warehouseId: null });
    await openRequests(user);

    expect(await screen.findByText(t.noWarehouse)).toBeInTheDocument();
    expect(listQueries).toHaveLength(0);
  });

  it('사유를 고르고 확인해야 사번과 함께 보내고, 같은 출고를 바로 다시 받는다', async () => {
    const user = userEvent.setup();
    const { cancels } = mount();
    await openReceipt(user);

    expect(screen.getByRole('button', { name: t.submit })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: t.reasons.qty }));
    await user.click(screen.getByRole('button', { name: t.submit }));
    expect(cancels).toHaveLength(0);
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: t.submit }),
    );

    await user.click(await screen.findByRole('button', { name: t.receiveAgain }));
    expect(await screen.findByRole('button', { name: r.submit })).toBeInTheDocument();
    expect(screen.queryByText(r.nothingLeft.title)).toBeNull();
    expect(cancels).toHaveLength(1);
    expect(cancels[0]?.headers.get('X-Worker-No')).toBe('100027');
  });

  it('취소하기 전에 스캔했던 출고도 받을 수 있는 상태로 다시 연다', async () => {
    const user = userEvent.setup();
    const { queryClient } = mount();
    queryClient.setQueryData(['putaway-tasks', 1], []);
    await screen.findByRole('button', { name: t.open });
    scan(ISSUE_NO);
    expect(await screen.findByText(r.nothingLeft.title)).toBeInTheDocument();
    act(() => {
      runBackStep();
    });

    await openReceipt(user);
    await user.click(screen.getByRole('button', { name: t.reasons.qty }));
    await submit(user);
    expect(await screen.findByText(t.done)).toBeInTheDocument();
    expect(queryClient.getQueryState(['putaway-tasks', 1])?.isInvalidated).toBe(true);

    await user.click(screen.getByRole('button', { name: t.receiveAgain }));
    expect(await screen.findByRole('button', { name: r.submit })).toBeInTheDocument();
    expect(screen.queryByText(r.nothingLeft.title)).toBeNull();
  });

  it('취소하면 취소 전에 읽은 받을 자재 목록을 버린다', async () => {
    const user = userEvent.setup();
    const { queryClient } = mount();
    const readList = () => queryClient.getQueryData(waitingIssueKeys.list(WAREHOUSE_ID));
    await waitFor(() => {
      expect(readList()).toBeDefined();
    });

    await openReceipt(user);
    await user.click(screen.getByRole('button', { name: t.reasons.qty }));
    await submit(user);
    expect(await screen.findByText(t.done)).toBeInTheDocument();

    expect(readList()).toBeUndefined();
  });

  it('취소를 보내지 못하면 받을 자재 목록을 남긴다', async () => {
    const user = userEvent.setup();
    const { cancels, queryClient } = mount({ answers: ['lostBeforeSaving'] });
    const readList = () => queryClient.getQueryData(waitingIssueKeys.list(WAREHOUSE_ID));
    await waitFor(() => {
      expect(readList()).toBeDefined();
    });

    await openReceipt(user);
    await user.click(screen.getByRole('button', { name: t.reasons.qty }));
    await submit(user);
    await waitFor(() => {
      expect(cancels).toHaveLength(1);
    });
    await waitFor(() => {
      expect(queryClient.isMutating()).toBe(0);
    });

    expect(readList()).toBeDefined();
  });

  it('고른 사유와 받은 전표의 판 번호를 싣는다', async () => {
    const user = userEvent.setup();
    const bodies: unknown[] = [];
    const { cancels } = mount();
    await openReceipt(user);
    await user.click(screen.getByRole('button', { name: t.reasons.other }));
    await user.type(screen.getByLabelText(t.reasonLabel), '  ');
    expect(screen.getByRole('button', { name: t.submit })).toBeDisabled();
    await user.type(screen.getByLabelText(t.reasonLabel), '대차 착오');
    await submit(user);

    await screen.findByText(t.done);
    for (const each of cancels) bodies.push(await each.json());
    expect(bodies).toEqual([{ versionNo: 1, cancelReason: '대차 착오' }]);
  });

  it('답을 못 받았고 처리도 안 됐으면, 다시 누를 때 같은 키로 보낸다', async () => {
    const user = userEvent.setup();
    const { cancels } = mount({ answers: ['lostBeforeSaving'] });
    await openReceipt(user);
    await user.click(screen.getByRole('button', { name: t.reasons.issue }));
    await submit(user);

    expect(await screen.findByText(t.unknown)).toBeInTheDocument();
    expect([...store.keys()].some((key) => key.includes('outbox'))).toBe(false);
    await submit(user);

    await screen.findByText(t.done);
    const keys = keysOf(cancels);
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
  });

  it('답을 못 받았어도 이력에 취소로 남았으면 취소된 것으로 알린다', async () => {
    const user = userEvent.setup();
    const { cancels } = mount({ answers: ['lostAfterSaving'] });
    await openReceipt(user);
    await user.click(screen.getByRole('button', { name: t.reasons.qty }));
    await submit(user);

    expect(await screen.findByText(t.done)).toBeInTheDocument();
    expect(screen.queryByText(t.unknown)).toBeNull();
    expect(cancels).toHaveLength(1);
  });

  it('거절되면 이유와 LOT 을 보이고, 풀고 나서 새 키로 다시 보낸다', async () => {
    const user = userEvent.setup();
    const message = '투입한 LOT 이 있어 입고을 취소할 수 없습니다. LOT: LOT-4';
    const { cancels } = mount({ answers: [{ code: 'STATE_LOCKED', message }] });
    await openReceipt(user);
    await user.click(screen.getByRole('button', { name: t.reasons.qty }));
    await submit(user);

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByText(t.failedTitle)).toBeInTheDocument();
    await submit(user);

    await screen.findByText(t.done);
    const keys = keysOf(cancels);
    expect(keys[0]).not.toBe(keys[1]);
  });

  it('다른 사람이 이미 취소했으면 다시 보내지 못한다', async () => {
    const user = userEvent.setup();
    const message = '이미 취소한 입고입니다.';
    mount({ answers: [{ code: 'STATE_LOCKED', message, alreadyCancelled: true }] });
    await openReceipt(user);
    await user.click(screen.getByRole('button', { name: t.reasons.qty }));
    await submit(user);

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.queryByText(t.done)).toBeNull();
    expect(screen.getByRole('button', { name: t.submit })).toBeDisabled();
  });

  it('그사이 전표가 바뀌었으면 새 판 번호로 다시 보낼 수 있다', async () => {
    const user = userEvent.setup();
    const { cancels } = mount({ answers: ['changedByOther'] });
    await openReceipt(user);
    await user.click(screen.getByRole('button', { name: t.reasons.qty }));
    await submit(user);

    expect(await screen.findByText(t.failedTitle)).toBeInTheDocument();
    await submit(user);

    await screen.findByText(t.done);
    expect(await cancels[1]?.json()).toMatchObject({ versionNo: 2 });
  });

  it.each([
    [STAGING, true],
    [null, false],
  ])('적치 대기로 받은 입고에만 적치 요청이 취소된다고 알린다 (%s)', async (role, shown) => {
    const user = userEvent.setup();
    mount({ destinationRole: role });
    await openReceipt(user);
    await user.click(screen.getByRole('button', { name: t.reasons.qty }));
    await user.click(screen.getByRole('button', { name: t.submit }));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(t.effects.again)).toBeInTheDocument();
    expect(within(dialog).queryByText(t.effects.putaway) !== null).toBe(shown);
  });

  it('덜 받은 입고은 모자란 수량을 함께 보인다', async () => {
    const user = userEvent.setup();
    mount({ receivedQty: 150 });
    await openReceipt(user);

    const table = await screen.findByRole('table');
    expect(await within(table).findByText(r.lines.short('50 EA'))).toBeInTheDocument();
    expect(within(table).getByText('150')).toBeInTheDocument();
  });

  it('연결이 끊기면 보낼 수 없고 이유를 보인다', async () => {
    const user = userEvent.setup();
    mount();
    await openReceipt(user);
    await user.click(screen.getByRole('button', { name: t.reasons.qty }));
    expect(screen.getByRole('button', { name: t.submit })).toBeEnabled();

    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });

    expect(screen.getByRole('button', { name: t.submit })).toBeDisabled();
    expect(screen.getByText(t.needConnection)).toBeInTheDocument();
  });

  it.each([
    ['PRODUCTION', true],
    ['MATERIAL', false],
  ])('재고 이동을 함께 받는 창고에만 이동분을 볼 곳을 알린다 (%s)', async (type, shown) => {
    const user = userEvent.setup();
    mount({ warehouseTypeCode: type });
    await screen.findByRole('button', { name: t.open });
    await openList(user);

    expect(await screen.findByText(t.dayCount(1))).toBeInTheDocument();
    if (shown) expect(await screen.findByText(t.transfers)).toBeInTheDocument();
    else expect(screen.queryByText(t.transfers)).toBeNull();
  });

  it('뒤로 가면 취소, 상세, 이력, 받을 자재 순서로 돌아온다', async () => {
    const user = userEvent.setup();
    mount();
    await openReceipt(user);
    const back = () => {
      act(() => {
        runBackStep();
      });
    };

    back();
    expect(await screen.findByRole('heading', { name: t.detail })).toBeInTheDocument();
    back();
    expect(await screen.findByRole('heading', { name: t.dayCount(1) })).toBeInTheDocument();
    back();
    expect(await screen.findByText(r.waiting.title)).toBeInTheDocument();
  });
});
