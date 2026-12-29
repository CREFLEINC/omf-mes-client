import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PopIdentityProvider, type PopIdentity } from '../../patterns/pop-identity';
import type { ReturnLabelLot, ReturnLabelResult } from '../pop-material-return/return-label-print';
import { PuToastHost } from '../../patterns/pop-uniform';
import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { type CloseAdjustment, type IssuedLotRow, type TransferTargets } from './lines';
import { PopFieldReturnScreen } from './screen';

const printLabels = vi.hoisted(() =>
  vi.fn((lots: readonly ReturnLabelLot[]): Promise<ReturnLabelResult[]> =>
    Promise.resolve(lots.map((each) => ({ lotId: each.lotId, outcome: 'printed', message: null }))),
  ),
);

vi.mock('../pop-material-return/return-label-print', () => ({
  RETURN_REISSUE_REASON: 'RETURN',
  useReturnLabelPrint: () => ({ print: printLabels, isPrinting: false }),
}));

beforeEach(() => {
  printLabels.mockClear();
});

const t = messages.fieldReturn;
const WORKER = '900031';
const WO = 610;

const lot = (extra: Partial<IssuedLotRow> = {}): IssuedLotRow => ({
  lotId: 32,
  lotNo: 'SYN-A-LOT2',
  itemId: 1,
  itemCode: 'SYN-A',
  itemName: '합성 자재 A',
  lotTypeCode: 'MATERIAL',
  uomId: 1,
  uomCode: 'EA',
  issuedQty: 100,
  fieldReturnQty: 0,
  warehouseReturnQty: 0,
  returnedQty: 0,
  scrappedQty: 0,
  filledQty: 0,
  transferredInQty: 0,
  transferredOutQty: 0,
  purgedQty: 0,
  remainingQty: 100,
  inputState: 'NONE',
  inputRequired: false,
  lastIssuedAt: '2026-11-30T09:00:00+07:00',
  ...extra,
});

const workOrder = (extra: Record<string, unknown> = {}) => ({
  workOrderId: WO,
  workOrderNo: 'SYN-WO-10',
  productionPlanId: 1,
  routingOperationId: 1,
  itemId: 90,
  itemCode: 'SYN-P',
  itemName: '합성 제품 P',
  processName: '합성 가공',
  orderQty: 100,
  uomId: 1,
  workOrderTypeCode: 'NORMAL',
  priorityNo: 1,
  statusCode: 'CLOSED',
  ...extra,
});

interface Options {
  route?: string;
  screenCodes?: string[];
  workOrder?: Record<string, unknown>;
  lots?: IssuedLotRow[];
  reject?: { status: number; body: unknown };
  rejectClosedList?: boolean;
  rejectWorkOrder?: boolean;
  targets?: TransferTargets;
  transfers?: CloseAdjustment[];
  terminalCode?: string;
}

const target = (extra: Partial<TransferTargets['items'][number]> = {}) => ({
  workOrderId: 612,
  workOrderNo: 'SYN-WO-12',
  statusCode: 'RELEASED',
  plannedStartAt: '2026-12-01T07:00:00+07:00',
  itemCode: 'SYN-P',
  itemName: '합성 제품 P',
  requiredQty: 80,
  unpickedQty: 80,
  ...extra,
});

const transfer = (extra: Partial<CloseAdjustment> = {}): CloseAdjustment => ({
  adjustmentId: 7201,
  workOrderId: WO,
  workOrderNo: 'SYN-WO-10',
  toWorkOrderId: 612,
  toWorkOrderNo: 'SYN-WO-12',
  kind: 'TRANSFER',
  lotId: 32,
  lotNo: 'SYN-A-LOT2',
  itemId: 1,
  itemCode: 'SYN-A',
  itemName: '합성 자재 A',
  qty: 20,
  uomCode: 'EA',
  terminalKindCode: 'POP',
  terminalCode: 'SYN-POP-7',
  createdAt: '2026-11-30T16:02:00+07:00',
  ...extra,
});

const unauthorized = () =>
  jsonResponse(
    { errors: [{ scope: 'screen', code: 'UNAUTHORIZED', message: '단말 인증 범위 밖입니다.' }] },
    { status: 401 },
  );

const render = (options: Options = {}) => {
  const posts: { path: string; body: unknown; headers: Headers }[] = [];
  const pathOf = (request: Request) => new URL(request.url).pathname;
  let lots = options.lots ?? [
    lot(),
    lot({
      lotId: 31,
      lotNo: 'SYN-A-LOT1',
      issuedQty: 120,
      remainingQty: 120,
      lastIssuedAt: '2026-11-30T08:00:00+07:00',
    }),
  ];
  const listQueries: URLSearchParams[] = [];
  let transfers = options.transfers;
  const targetQueries: URLSearchParams[] = [];
  const fetch = createStubFetch([
    {
      match: (request) => /\/transfer-targets$/u.test(pathOf(request)),
      respond: (request) => {
        targetQueries.push(new URL(request.url).searchParams);
        return jsonResponse(options.targets ?? { surplusQty: null, uomCode: 'EA', items: [] });
      },
    },
    {
      match: (request) => request.method === 'GET' && /\/close-adjustments$/u.test(pathOf(request)),
      respond: () =>
        transfers === undefined ? unauthorized() : jsonResponse({ items: transfers }),
    },
    {
      match: (request) => pathOf(request) === '/mdm/terminals/7/accessible-screens',
      respond: () =>
        jsonResponse({ terminalId: 7, screenCodes: options.screenCodes ?? ['P-02-16'] }),
    },
    {
      match: (request) => pathOf(request) === '/production/work-orders',
      respond: (request) => {
        const params = new URL(request.url).searchParams;
        listQueries.push(params);
        const closed = params.get('statusCode') === 'CLOSED';
        if (closed && options.rejectClosedList === true) return unauthorized();
        const items = closed
          ? [workOrder()]
          : [workOrder({ workOrderId: 611, workOrderNo: 'SYN-WO-11', statusCode: 'IN_PROGRESS' })];
        return jsonResponse({ items, page: { page: 1, size: 20, total: items.length } });
      },
    },
    {
      match: (request) => /^\/production\/work-orders\/\d+$/u.test(pathOf(request)),
      respond: () =>
        options.rejectWorkOrder === true
          ? unauthorized()
          : jsonResponse({ ...workOrder(), ...options.workOrder }),
    },
    {
      match: (request) => /\/issued-lots$/u.test(pathOf(request)),
      respond: () => jsonResponse({ items: lots }),
    },
    {
      match: (request) =>
        request.method === 'POST' && /\/close-adjustments$/u.test(pathOf(request)),
      respond: async (request) => {
        const body = (await request.clone().json()) as {
          kind: string;
          lotId: number;
          qty: number;
          toWorkOrderId?: number;
          reasonCode?: string;
        };
        posts.push({ path: pathOf(request), body, headers: request.headers });
        if (options.reject !== undefined)
          return jsonResponse(options.reject.body, { status: options.reject.status });
        if (body.kind === 'SCRAP') {
          lots = lots.map((row) =>
            row.lotId === body.lotId
              ? {
                  ...row,
                  scrappedQty: row.scrappedQty + body.qty,
                  remainingQty: row.remainingQty - body.qty,
                }
              : row,
          );
          return jsonResponse(
            {
              adjustmentId: 7301,
              workOrderId: WO,
              kind: 'SCRAP',
              itemId: 1,
              itemCode: 'SYN-A',
              itemName: '합성 자재 A',
              lotId: body.lotId,
              lotNo: 'SYN-A-LOT2',
              qty: body.qty,
              uomCode: 'EA',
              reasonCode: body.reasonCode,
              reasonName: '낙하',
              createdAt: '2026-11-30T16:02:00+07:00',
            },
            { status: 201 },
          );
        }
        if (body.kind === 'TRANSFER') {
          lots = lots.map((row) =>
            row.lotId === body.lotId
              ? {
                  ...row,
                  transferredOutQty: row.transferredOutQty + body.qty,
                  remainingQty: row.remainingQty - body.qty,
                }
              : row,
          );
          const record = transfer({ qty: body.qty, toWorkOrderId: body.toWorkOrderId ?? 0 });
          if (transfers !== undefined) transfers = [...transfers, record];
          return jsonResponse(record, { status: 201 });
        }
        lots = lots.map((row) =>
          row.lotId === body.lotId
            ? {
                ...row,
                fieldReturnQty: row.fieldReturnQty + body.qty,
                returnedQty: row.returnedQty + body.qty,
              }
            : row,
        );
        return jsonResponse(
          {
            adjustmentId: 7101,
            workOrderId: WO,
            kind: 'FIELD_RETURN',
            itemId: 1,
            itemCode: 'SYN-A',
            itemName: '합성 자재 A',
            lotId: body.lotId,
            lotNo: 'SYN-A-LOT2',
            qty: body.qty,
            uomCode: 'EA',
            terminalKindCode: 'POP',
            createdAt: '2026-11-30T16:02:00+07:00',
          },
          { status: 201 },
        );
      },
    },
    {
      match: (request) => /\/mdm\/code-values$/u.test(pathOf(request)),
      respond: () =>
        jsonResponse({
          items: [
            { code: 'CONTAMINATED', codeName: '오염' },
            { code: 'DROPPED', codeName: '낙하' },
          ],
          page: { page: 1, size: 200, total: 2 },
        }),
    },
    {
      match: (request) => request.method === 'POST' && /:cancel$/u.test(pathOf(request)),
      respond: (request) => {
        posts.push({ path: pathOf(request), body: null, headers: request.headers });
        return jsonResponse({
          adjustmentId: 7101,
          workOrderId: WO,
          kind: 'FIELD_RETURN',
          itemId: 1,
          itemCode: 'SYN-A',
          itemName: '합성 자재 A',
          lotId: 32,
          lotNo: 'SYN-A-LOT2',
          qty: 15,
          createdAt: '2026-11-30T16:02:00+07:00',
          cancelledAt: '2026-11-30T16:05:00+07:00',
        });
      },
    },
  ]);
  const identity: PopIdentity = {
    terminalId: 7,
    processes: [],
    equipment: null,
    workerNo: WORKER,
    plantId: 7701,
    terminalCode: options.terminalCode ?? 'SYN-POP-7',
  };
  renderWithProviders(
    <PopIdentityProvider value={identity}>
      <PopFieldReturnScreen />
      <PuToastHost />
    </PopIdentityProvider>,
    { fetch, route: options.route ?? `/pop/field-return?workOrderId=${String(WO)}` },
  );
  return { posts, listQueries, targetQueries };
};

const press = async (user: ReturnType<typeof userEvent.setup>, digits: string) => {
  for (const digit of digits) {
    const key = screen.getAllByRole('button', { name: digit }).at(-1);
    if (key === undefined) throw new Error(`키 ${digit} 가 없다`);
    await user.click(key);
  }
};

const scan = async (user: ReturnType<typeof userEvent.setup>, lotNo: string) => {
  await user.type(await screen.findByRole('textbox', { name: t.scanLabel }), `${lotNo}{Enter}`);
};

describe('P-02-16 반납 처리 화면', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('US4-2 LOT 스캔 → 수량 → 등록 — kind FIELD_RETURN · 사번 헤더, 재고는 그대로라는 안내', async () => {
    const user = userEvent.setup();
    const { posts } = render();
    await screen.findByRole('list', { name: t.lotsTitle });
    await scan(user, 'SYN-A-LOT2');
    expect(await screen.findByText('반납 가능 100 EA. 재고는 변경되지 않습니다.')).toBeTruthy();
    expect(screen.getByRole('button', { name: t.submit })).toBeDisabled();
    await press(user, '15');
    await user.click(screen.getByRole('button', { name: t.submit }));
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]?.body).toEqual({ kind: 'FIELD_RETURN', lotId: 32, qty: 15 });
    expect(posts[0]?.headers.get('X-Worker-No')).toBe(WORKER);
    expect(posts[0]?.headers.get('Idempotency-Key')).toBeTruthy();
    expect(await screen.findByText(/반납 처리했습니다\. SYN-A-LOT2 15 EA/)).toBeTruthy();
    expect(await screen.findByText('반납 가능 85 EA')).toBeTruthy();
  });

  it('#514 실적으로 쓴 양을 뺀 남은 양을 「반납 가능」으로 보이고 수량 기본값으로 채운다 — 상한은 출고 기준 그대로', async () => {
    const user = userEvent.setup();
    const { posts } = render({
      lots: [
        lot({ issuedQty: 5000, transferredOutQty: 660, remainingQty: 4340, leftoverQty: 3560 }),
      ],
    });
    const list = await screen.findByRole('list', { name: t.lotsTitle });
    expect(await within(list).findByText('반납 가능 3,560 EA')).toBeTruthy();
    await scan(user, 'SYN-A-LOT2');
    expect(await screen.findByText('반납 가능 3,560 EA. 재고는 변경되지 않습니다.')).toBeTruthy();
    expect(screen.getByRole('textbox', { name: t.qtyLabel })).toHaveValue('3560');
    // 짐작값보다 더 남았으면 그대로 반납할 수 있다 — 출고 기준 상한(4,340)까지.
    await user.click(screen.getByRole('button', { name: t.submit }));
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]?.body).toEqual({ kind: 'FIELD_RETURN', lotId: 32, qty: 3560 });
  });

  it('반제품 생산 LOT — 「되돌림 가능」을 보이고, 이관도 열리며 [되돌림] 은 서버 기본값과 상관없이 재공으로 되돌린다', async () => {
    const user = userEvent.setup();
    const semi = lot({
      lotId: 51,
      lotNo: 'SYN-S-LOT1',
      itemCode: 'SYN-S',
      lotTypeCode: 'PRODUCTION',
      issuedQty: 13,
      remainingQty: 3,
      productionLotReturnableQty: 13,
      returnDestinationDefault: 'WAREHOUSE',
      returnWarehouse: { warehouseId: 20, warehouseCode: 'WH20', warehouseName: '합성 제품창고' },
    });
    const { posts } = render({ lots: [semi] });
    const list = await screen.findByRole('list', { name: t.lotsTitle });
    expect(await within(list).findByText('되돌림 가능 13 EA')).toBeTruthy();
    await scan(user, 'SYN-S-LOT1');
    expect(await screen.findByText('되돌림 가능 13 EA. 재공창고로 되돌립니다.')).toBeTruthy();
    expect(screen.getByRole('button', { name: t.transfer.open })).toBeEnabled();
    await press(user, '3');
    await user.click(screen.getByRole('button', { name: t.lotReturn.submit }));
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]?.body).toEqual({
      kind: 'PRODUCTION_LOT_RETURN',
      lotId: 51,
      qty: 3,
      destination: 'IN_PROCESS',
    });
    expect(posts[0]?.headers.get('X-Worker-No')).toBe(WORKER);
    expect(await screen.findByText('재공창고로 되돌렸습니다. SYN-S-LOT1 3 EA')).toBeTruthy();
    expect(printLabels).not.toHaveBeenCalled();
  });

  it('US4-1 내 등록 취소 — 방금 등록한 반납을 확인 뒤 :cancel', async () => {
    const user = userEvent.setup();
    const { posts } = render();
    await screen.findByRole('list', { name: t.lotsTitle });
    await scan(user, 'SYN-A-LOT2');
    await press(user, '15');
    await user.click(screen.getByRole('button', { name: t.submit }));
    const mine = await screen.findByRole('region', { name: t.mineTitle });
    await user.click(within(mine).getByRole('button', { name: t.cancelOf('SYN-A-LOT2') }));
    const dialog = await screen.findByRole('dialog', { name: t.cancelTitle });
    await user.click(within(dialog).getByRole('button', { name: t.cancelConfirm }));
    await waitFor(() => expect(posts.at(-1)?.path).toMatch(/close-adjustments\/7101:cancel$/u));
    expect(posts.at(-1)?.headers.get('X-Worker-No')).toBe(WORKER);
    expect(await screen.findByText(t.cancelled('SYN-A-LOT2'))).toBeTruthy();
    expect(screen.queryByRole('region', { name: t.mineTitle })).toBeNull();
  });
});

describe('P-02-16 반납 처리 화면 — 반납 라벨(#2772)', () => {
  it('반납이 등록되면 같은 LOT 라벨을 반납 수량으로 바로 인쇄한다', async () => {
    const user = userEvent.setup();
    render();
    await screen.findByRole('list', { name: t.lotsTitle });
    await scan(user, 'SYN-A-LOT2');
    await press(user, '15');
    await user.click(screen.getByRole('button', { name: t.submit }));
    await waitFor(() => expect(printLabels).toHaveBeenCalledTimes(1));
    expect(printLabels.mock.calls[0]?.[0]).toEqual([
      { lotId: 32, lotNo: 'SYN-A-LOT2', itemCode: 'SYN-A', itemName: '합성 자재 A', qty: 15 },
    ]);
    expect(await screen.findByText(t.label.printed('SYN-A-LOT2'))).toBeTruthy();
  });

  it('인쇄가 실패해도 반납은 남고, 반납 목록 줄의 [다시 인쇄] 로 다시 찍는다', async () => {
    const user = userEvent.setup();
    printLabels.mockResolvedValueOnce([
      { lotId: 32, outcome: 'printFailed', message: '용지 없음' },
    ]);
    const { posts } = render();
    await screen.findByRole('list', { name: t.lotsTitle });
    await scan(user, 'SYN-A-LOT2');
    await press(user, '15');
    await user.click(screen.getByRole('button', { name: t.submit }));
    expect(await screen.findByText(t.label.failed('용지 없음'))).toBeTruthy();
    const mine = await screen.findByRole('region', { name: t.mineTitle });
    expect(within(mine).getByRole('button', { name: t.cancelOf('SYN-A-LOT2') })).toBeTruthy();
    await user.click(within(mine).getByRole('button', { name: t.label.retryOf('SYN-A-LOT2') }));
    await waitFor(() => expect(printLabels).toHaveBeenCalledTimes(2));
    expect(printLabels.mock.calls[1]?.[0]).toEqual([
      { lotId: 32, lotNo: 'SYN-A-LOT2', itemCode: 'SYN-A', itemName: '합성 자재 A', qty: 15 },
    ]);
    expect(await screen.findByText(t.label.printed('SYN-A-LOT2'))).toBeTruthy();
    expect(within(mine).queryByRole('button', { name: t.label.retryOf('SYN-A-LOT2') })).toBeNull();
    expect(posts.filter((each) => /\/close-adjustments$/u.test(each.path))).toHaveLength(1);
  });

  it('반납을 취소하면 붙인 반납 라벨을 떼라고 안내한다', async () => {
    const user = userEvent.setup();
    render();
    await screen.findByRole('list', { name: t.lotsTitle });
    await scan(user, 'SYN-A-LOT2');
    await press(user, '15');
    await user.click(screen.getByRole('button', { name: t.submit }));
    const mine = await screen.findByRole('region', { name: t.mineTitle });
    await user.click(within(mine).getByRole('button', { name: t.cancelOf('SYN-A-LOT2') }));
    const dialog = await screen.findByRole('dialog', { name: t.cancelTitle });
    await user.click(within(dialog).getByRole('button', { name: t.cancelConfirm }));
    expect(await screen.findByText(t.cancelled('SYN-A-LOT2'))).toBeTruthy();
    expect(screen.getByText(t.label.cancelHint)).toBeTruthy();
  });
});

const tt = t.transfer;

describe('P-02-16 반납 처리 화면 — 다음 작업지시로 이관', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('LOT 을 고르면 [다음 작업지시로 이관] 이 켜지고, 받을 작업지시가 하나면 골라 두고 남는 양을 채워 둔다', async () => {
    const user = userEvent.setup();
    const { posts, targetQueries } = render({
      targets: { surplusQty: 20, uomCode: 'EA', items: [target()] },
    });
    await screen.findByRole('list', { name: t.lotsTitle });
    expect(screen.getByRole('button', { name: tt.open })).toBeDisabled();
    await scan(user, 'SYN-A-LOT2');
    await user.click(screen.getByRole('button', { name: tt.open }));
    const list = await screen.findByRole('list', { name: tt.title });
    expect(targetQueries[0]?.get('lotId')).toBe('32');
    expect(within(list).getByRole('button', { pressed: true })).toHaveTextContent('SYN-WO-12');
    expect(within(list).getByText('소요 80 EA')).toBeTruthy();
    expect(screen.getByRole('textbox', { name: tt.qtyLabel })).toHaveValue('20');
    await user.click(screen.getByRole('button', { name: tt.submit }));
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]?.body).toEqual({ kind: 'TRANSFER', lotId: 32, qty: 20, toWorkOrderId: 612 });
    expect(posts[0]?.headers.get('X-Worker-No')).toBe(WORKER);
    expect(posts[0]?.headers.get('Idempotency-Key')).toBeTruthy();
    expect(await screen.findByText(tt.done('SYN-A-LOT2', '20 EA', 'SYN-WO-12'))).toBeTruthy();
    const mine = await screen.findByRole('region', { name: tt.listTitle });
    expect(within(mine).getByText(tt.toWorkOrder('SYN-WO-12'))).toBeTruthy();
    expect(within(mine).getByRole('button', { name: tt.cancelOf('SYN-A-LOT2') })).toBeTruthy();
    expect(await screen.findByText('반납 가능 80 EA')).toBeTruthy();
  });

  it('받을 작업지시가 여럿이면 고르기 전에는 [이관] 이 꺼져 있고, 수량은 고쳐 적을 수 있다', async () => {
    const user = userEvent.setup();
    const { posts } = render({
      targets: {
        surplusQty: 20,
        uomCode: 'EA',
        items: [target(), target({ workOrderId: 613, workOrderNo: 'SYN-WO-13' })],
      },
    });
    await screen.findByRole('list', { name: t.lotsTitle });
    await scan(user, 'SYN-A-LOT2');
    await user.click(screen.getByRole('button', { name: tt.open }));
    const list = await screen.findByRole('list', { name: tt.title });
    expect(screen.getByRole('button', { name: tt.submit })).toBeDisabled();
    await user.click(within(list).getByText('SYN-WO-13'));
    await press(user, '35');
    expect(screen.getByRole('textbox', { name: tt.qtyLabel })).toHaveValue('35');
    await user.click(screen.getByRole('button', { name: tt.submit }));
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]?.body).toEqual({ kind: 'TRANSFER', lotId: 32, qty: 35, toWorkOrderId: 613 });
  });

  it('남은 양보다 많이 적으면 「가능 n」, [LOT 다시 선택] 은 보내지 않고 LOT 목록으로 돌아간다', async () => {
    const user = userEvent.setup();
    const { posts } = render({ targets: { surplusQty: null, uomCode: 'EA', items: [target()] } });
    await screen.findByRole('list', { name: t.lotsTitle });
    await scan(user, 'SYN-A-LOT2');
    await user.click(screen.getByRole('button', { name: tt.open }));
    await screen.findByRole('list', { name: tt.title });
    expect(screen.getByRole('textbox', { name: tt.qtyLabel })).toHaveValue('');
    expect(screen.getByRole('button', { name: tt.submit })).toBeDisabled();
    await press(user, '120');
    expect(await screen.findByText(tt.over('100'))).toBeTruthy();
    expect(screen.getByRole('button', { name: tt.submit })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: tt.back }));
    expect(await screen.findByRole('list', { name: t.lotsTitle })).toBeTruthy();
    expect(posts).toHaveLength(0);
  });

  it('이관 목록 — 이관한 것과 이관 받은 것을 함께 보이고, 이 단말이 이관한 줄만 취소한다', async () => {
    const user = userEvent.setup();
    const { posts } = render({
      lots: [
        lot({ transferredOutQty: 20, remainingQty: 80 }),
        lot({
          lotId: 40,
          lotNo: 'SYN-A-LOT4',
          issuedQty: 0,
          transferredInQty: 12,
          remainingQty: 12,
        }),
      ],
      transfers: [
        transfer(),
        transfer({
          adjustmentId: 7203,
          workOrderId: 609,
          workOrderNo: 'SYN-WO-09',
          toWorkOrderId: WO,
          toWorkOrderNo: 'SYN-WO-10',
          lotId: 40,
          lotNo: 'SYN-A-LOT4',
          qty: 12,
        }),
      ],
    });
    const mine = await screen.findByRole('region', { name: tt.listTitle });
    expect(within(mine).getByText(tt.toWorkOrder('SYN-WO-12'))).toBeTruthy();
    expect(within(mine).getByText(tt.fromWorkOrder('SYN-WO-09'))).toBeTruthy();
    expect(within(mine).getAllByText(messages.materialUnit.box)).toHaveLength(2);
    expect(within(mine).queryByRole('button', { name: tt.cancelOf('SYN-A-LOT4') })).toBeNull();
    await user.click(within(mine).getByRole('button', { name: tt.cancelOf('SYN-A-LOT2') }));
    const dialog = await screen.findByRole('dialog', { name: tt.cancelTitle });
    await user.click(within(dialog).getByRole('button', { name: tt.cancelConfirm }));
    await waitFor(() => expect(posts.at(-1)?.path).toMatch(/close-adjustments\/7201:cancel$/u));
    expect(posts.at(-1)?.headers.get('X-Worker-No')).toBe(WORKER);
    expect(await screen.findByText(tt.cancelled('SYN-A-LOT2'))).toBeTruthy();
  });
});

describe('P-02-16 반납 처리 화면 — 폐기', () => {
  const sc = t.scrap;

  it('자재 LOT 을 고르면 [폐기] 가 켜지고, 사유 코드로 폐기를 등록한 뒤 반납 가능이 그만큼 준다', async () => {
    const user = userEvent.setup();
    const { posts } = render();
    await screen.findByRole('list', { name: t.lotsTitle });
    expect(screen.getByRole('button', { name: sc.open })).toBeDisabled();
    await scan(user, 'SYN-A-LOT2');
    await user.click(screen.getByRole('button', { name: sc.open }));
    const dialog = await screen.findByRole('dialog', { name: sc.title });
    expect(within(dialog).getByText('100')).toBeTruthy();
    await user.click(await within(dialog).findByRole('button', { name: '낙하' }));
    for (const key of '12') await user.click(within(dialog).getByRole('button', { name: key }));
    await user.click(within(dialog).getByRole('button', { name: sc.submit }));

    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]?.body).toEqual({ kind: 'SCRAP', lotId: 32, qty: 12, reasonCode: 'DROPPED' });
    expect(posts[0]?.headers.get('X-Worker-No')).toBe(WORKER);
    expect(await screen.findByText(sc.done('SYN-A-LOT2', '12 EA'))).toBeTruthy();
    const mine = screen.getByRole('region', { name: t.mineTitle });
    expect(within(mine).getByText(sc.mineLine('SYN-A-LOT2', '12 EA', '낙하'))).toBeTruthy();
    expect(await screen.findByText('반납 가능 88 EA')).toBeTruthy();
  });

  it('방금 등록한 폐기를 확인 뒤 취소한다', async () => {
    const user = userEvent.setup();
    const { posts } = render();
    await screen.findByRole('list', { name: t.lotsTitle });
    await scan(user, 'SYN-A-LOT2');
    await user.click(screen.getByRole('button', { name: sc.open }));
    const dialog = await screen.findByRole('dialog', { name: sc.title });
    await user.click(await within(dialog).findByRole('button', { name: '오염' }));
    await user.click(within(dialog).getByRole('button', { name: '5' }));
    await user.click(within(dialog).getByRole('button', { name: sc.submit }));
    const mine = await screen.findByRole('region', { name: t.mineTitle });
    await user.click(within(mine).getByRole('button', { name: sc.undoOf('SYN-A-LOT2') }));
    const confirm = await screen.findByRole('dialog', { name: sc.cancelTitle });
    await user.click(within(confirm).getByRole('button', { name: sc.cancelConfirm }));
    await waitFor(() => expect(posts.at(-1)?.path).toMatch(/close-adjustments\/7301:cancel$/u));
    expect(await screen.findByText(sc.undone('SYN-A-LOT2'))).toBeTruthy();
    expect(screen.queryByRole('region', { name: t.mineTitle })).toBeNull();
  });
});
