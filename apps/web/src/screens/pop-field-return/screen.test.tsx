import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PopIdentityProvider, type PopIdentity } from '../../patterns/pop-identity';
import { PuToastHost } from '../../patterns/pop-uniform';
import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import {
  findIssuedLot,
  issuedLotsOf,
  returnQtyProblemOf,
  returnableOf,
  workOrderStateOf,
  type IssuedLotRow,
} from './lines';
import { PopFieldReturnScreen } from './screen';

/*
 * 피처 020 P-02-16 반납 처리(시안 ⑤ · 이야기 4). 시험 이름 앞 ID 는 verification.md 의 것이다. 값은 모두 합성값이다.
 */
const t = messages.fieldReturn;
const WORKER = '900031';
const WO = 610;

const lot = (extra: Partial<IssuedLotRow> = {}): IssuedLotRow => ({
  lotId: 32,
  lotNo: 'SYN-A-LOT2',
  itemId: 1,
  itemCode: 'SYN-A',
  itemName: '합성 자재 A',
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

describe('반납 처리 — 순수 판정', () => {
  it('US4-1 US4-4 반납 가능 = 출고 − 현장 반납 − 폐기(창고 반납은 큰 쪽만 세므로 빼지 않는다)', () => {
    expect(returnableOf(lot({ warehouseReturnQty: 15, returnedQty: 15 }))).toBe(100);
    expect(returnableOf(lot({ fieldReturnQty: 15, returnedQty: 15, scrappedQty: 5 }))).toBe(80);
  });

  it('US4-3 이 W/O 로 나간 LOT 만 — 출고 없는 채움 LOT 도 빼고, 나중에 나간 LOT 이 위', () => {
    const rows = [
      lot({ lotId: 31, lotNo: 'SYN-A-LOT1', lastIssuedAt: '2026-11-30T08:00:00+07:00' }),
      lot(),
      (() => {
        /* 채움으로만 들어온 LOT — 서버가 lastIssuedAt 키를 싣지 않는다. */
        const filled = lot({ lotId: 49, lotNo: 'SYN-B-LOT9', issuedQty: 0, inputState: 'FILLED' });
        delete filled.lastIssuedAt;
        return filled;
      })(),
    ];
    expect(issuedLotsOf(rows).map((row) => row.lotNo)).toEqual(['SYN-A-LOT2', 'SYN-A-LOT1']);
    expect(findIssuedLot(rows, ' SYN-A-LOT2 ')?.lotId).toBe(32);
    expect(findIssuedLot(rows, 'SYN-A-LOT3')).toBeNull();
    expect(findIssuedLot(rows, 'SYN-B-LOT9')).toBeNull();
  });

  it('US2-5 수량 — 비면 막고, 반납 가능보다 많으면 「가능 n」', () => {
    expect(returnQtyProblemOf('', 100)).toBe('empty');
    expect(returnQtyProblemOf('0', 100)).toBe('empty');
    expect(returnQtyProblemOf('120', 100)).toBe('over');
    expect(returnQtyProblemOf('15', 100)).toBeNull();
  });

  it('US4-6 W/O 상태 — 진행 · 마감(최종 마감 전) · 최종 마감', () => {
    expect(workOrderStateOf(workOrder({ statusCode: 'IN_PROGRESS' }) as never)).toBe('open');
    expect(workOrderStateOf(workOrder() as never)).toBe('notFinalized');
    expect(workOrderStateOf(workOrder({ finalizedAt: '2026-11-30T17:00:00+07:00' }) as never)).toBe(
      'finalized',
    );
  });
});

interface Options {
  route?: string;
  screenCodes?: string[];
  workOrder?: Record<string, unknown>;
  lots?: IssuedLotRow[];
  reject?: { status: number; body: unknown };
  /** 마감 W/O 목록 질의를 401 로 거절한다(단말 읽기 범위 밖 — 020 검증 F1). */
  rejectClosedList?: boolean;
  /** W/O 단건 읽기를 401 로 거절한다. */
  rejectWorkOrder?: boolean;
}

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
  const fetch = createStubFetch([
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
        const body = (await request.clone().json()) as { lotId: number; qty: number };
        posts.push({ path: pathOf(request), body, headers: request.headers });
        if (options.reject !== undefined)
          return jsonResponse(options.reject.body, { status: options.reject.status });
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
  };
  renderWithProviders(
    <PopIdentityProvider value={identity}>
      <PopFieldReturnScreen />
      <PuToastHost />
    </PopIdentityProvider>,
    { fetch, route: options.route ?? `/pop/field-return?workOrderId=${String(WO)}` },
  );
  return { posts, listQueries };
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

  it('US4-1 W/O 고르기 — 진행 · 마감(최종 마감 전)을 함께 보이고 고른 W/O 의 LOT 목록으로 간다', async () => {
    const user = userEvent.setup();
    render({ route: '/pop/field-return' });
    const list = await screen.findByRole('list', { name: t.chooseTitle });
    expect(await within(list).findByText('SYN-WO-10')).toBeTruthy();
    expect(within(list).getByText('SYN-WO-11')).toBeTruthy();
    expect(screen.getByRole('button', { name: t.next })).toBeDisabled();
    await user.click(within(list).getByText('SYN-WO-10'));
    await user.click(screen.getByRole('button', { name: t.next }));
    expect(await screen.findByRole('list', { name: t.lotsTitle })).toBeTruthy();
  });

  it('F1 두 목록 질의에 fieldReturn=true, 마감 목록이 거절돼도 진행 W/O 는 보이고 일부 못 읽었다고 알린다', async () => {
    const { listQueries } = render({ route: '/pop/field-return', rejectClosedList: true });
    const list = await screen.findByRole('list', { name: t.chooseTitle });
    expect(await within(list).findByText('SYN-WO-11')).toBeTruthy();
    expect(within(list).queryByText('SYN-WO-10')).toBeNull();
    expect(screen.getByText(t.workOrdersPartial)).toBeTruthy();
    expect(screen.queryByText(t.workOrdersFailed)).toBeNull();
    expect(listQueries).toHaveLength(2);
    expect(listQueries.every((params) => params.get('fieldReturn') === 'true')).toBe(true);
  });

  it('F1 W/O 단건을 못 읽어도 출고 LOT 을 묻고, 출고 안 된 LOT 문구에 빈 W/O 자리가 남지 않는다', async () => {
    const user = userEvent.setup();
    render({ rejectWorkOrder: true });
    expect(await screen.findByText(t.workOrderFailed)).toBeTruthy();
    await screen.findByRole('list', { name: t.lotsTitle });
    await scan(user, 'SYN-A-LOT3');
    expect(await screen.findByText(/SYN-A-LOT3 는 이 작업지시로 나가지 않았습니다\./)).toBeTruthy();
  });

  it('US4-1 주소로 workOrderId 를 넘겨받으면 고르기를 건너뛰고 LOT · 반납 가능 양을 보인다', async () => {
    render();
    const list = await screen.findByRole('list', { name: t.lotsTitle });
    await within(list).findByText('SYN-A-LOT1');
    const lotNos = within(list)
      .getAllByRole('button')
      .map((button) => within(button).getByText(/SYN-A-LOT/).textContent);
    expect(lotNos).toEqual(['SYN-A-LOT2', 'SYN-A-LOT1']);
    expect(within(list).getByText('반납 가능 100 EA')).toBeTruthy();
    expect(screen.getByText('마감 · 최종 마감 전')).toBeTruthy();
  });

  it('US4-2 LOT 스캔 → 수량 → 등록 — kind FIELD_RETURN · 사번 헤더, 재고는 그대로라는 안내', async () => {
    const user = userEvent.setup();
    const { posts } = render();
    await screen.findByRole('list', { name: t.lotsTitle });
    await scan(user, 'SYN-A-LOT2');
    expect(await screen.findByText('반납 가능 100 EA. 재고는 바뀌지 않습니다.')).toBeTruthy();
    expect(screen.getByRole('button', { name: t.submit })).toBeDisabled();
    await press(user, '15');
    await user.click(screen.getByRole('button', { name: t.submit }));
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]?.body).toEqual({ kind: 'FIELD_RETURN', lotId: 32, qty: 15 });
    expect(posts[0]?.headers.get('X-Worker-No')).toBe(WORKER);
    expect(posts[0]?.headers.get('Idempotency-Key')).toBeTruthy();
    expect(await screen.findByText(/반납 처리했습니다 — SYN-A-LOT2 15 EA/)).toBeTruthy();
    expect(await screen.findByText('반납 가능 85 EA')).toBeTruthy();
  });

  it('US4-3 이 W/O 로 출고 안 된 LOT 스캔 → 「이 W/O 로 출고된 자재 LOT 이 아닙니다.」, 수량 칸 꺼짐', async () => {
    const user = userEvent.setup();
    render();
    await screen.findByRole('list', { name: t.lotsTitle });
    await scan(user, 'SYN-A-LOT3');
    expect(await screen.findByText(t.notIssued)).toBeTruthy();
    expect(screen.getByText(/SYN-A-LOT3 는 SYN-WO-10 으로 나가지 않았습니다\./)).toBeTruthy();
    expect(screen.getByRole('button', { name: t.submit })).toBeDisabled();
  });

  it('US2-5 반납 가능보다 많이 넣으면 「가능 n」, 서버 409 문구는 그대로', async () => {
    const user = userEvent.setup();
    render({
      reject: {
        status: 409,
        body: {
          code: 'QTY_EXCEEDED',
          message: '이 W/O 로 나간 양보다 많이 반납·폐기할 수 없습니다 (가능 10)',
        },
      },
    });
    await screen.findByRole('list', { name: t.lotsTitle });
    await scan(user, 'SYN-A-LOT2');
    await press(user, '120');
    expect(await screen.findByText(t.over('100'))).toBeTruthy();
    expect(screen.getByRole('button', { name: t.submit })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: messages.popUniform.keypad.backspace }));
    await user.click(screen.getByRole('button', { name: messages.popUniform.keypad.backspace }));
    await user.click(screen.getByRole('button', { name: t.submit }));
    expect(
      await screen.findByText(/이 W\/O 로 나간 양보다 많이 반납·폐기할 수 없습니다 \(가능 10\)/),
    ).toBeTruthy();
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

  it('US4-6 최종 마감된 W/O — 「최종 마감된 작업지시라 반납 처리할 수 없습니다.」, LOT 을 묻지 않는다', async () => {
    render({ workOrder: { finalizedAt: '2026-11-30T17:00:00+07:00' } });
    expect(await screen.findByText(t.finalized)).toBeTruthy();
    expect(screen.queryByRole('list', { name: t.lotsTitle })).toBeNull();
    expect(screen.getByRole('button', { name: t.submit })).toBeDisabled();
  });

  it('오프라인이면 「오프라인에서는 반납 처리를 할 수 없습니다.」, 스캔 칸이 꺼진다(대기열 없음)', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    render();
    expect(await screen.findByText(t.offline)).toBeTruthy();
    expect(screen.getByRole('textbox', { name: t.scanLabel })).toBeDisabled();
  });

  it('FR-014 화면 정책에 P-02-16 이 없는 단말은 주소로 들어와도 홈으로 보낸다', async () => {
    render({ screenCodes: ['P-02-03', 'P-02-14'] });
    await waitFor(() => {
      expect(screen.queryByRole('main', { name: t.title })).toBeNull();
    });
  });
});
