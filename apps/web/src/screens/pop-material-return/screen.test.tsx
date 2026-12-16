import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { jsonResponse } from '../../test/api-harness';
import { doneTextOf, returnedLotsOf } from './screen';
import { WORKER, lookupOf, pressKeys, receivedOf, renderReturn, scanLot } from './test-kit';

const t = messages.materialReturn;
const LOT_A = 'SYN-M00000220261120000031';
const LOT_B = 'SYN-M00000220261127000039';
const LOT_C = 'SYN-M00000220261121000012';

const setOnline = (value: boolean): void => {
  Object.defineProperty(globalThis.navigator, 'onLine', { value, configurable: true });
};

beforeEach(() => {
  globalThis.localStorage.clear();
  setOnline(true);
});

afterEach(() => {
  setOnline(true);
  globalThis.localStorage.clear();
});

const table = () => screen.getByRole('group', { name: t.pop.table.label });
const submitButton = (lines: number) => screen.getByRole('button', { name: t.pop.submit(lines) });

describe('P-01-03 반납 입고', () => {
  it('US1-1 · SC-005 LOT 을 스캔하면 줄이 생기고 품목·LOT·반납 가능·적치 대기가 보이며, 수량 칸에는 남은 양이 들어 있고 W/O 는 묻지도 보이지도 않는다', async () => {
    const user = userEvent.setup();
    const { sent } = renderReturn();

    await scanLot(user, LOT_A);

    expect(sent.find((each) => each.path.endsWith('/lot-lookup'))?.search.get('lotNo')).toBe(LOT_A);
    const row = within(table()).getAllByRole('row')[1] as HTMLElement;
    expect(within(row).getByText('SYN-A100')).toBeTruthy();
    expect(within(row).getByText('합성 볼트 M4×10')).toBeTruthy();
    expect(within(row).getByText('100 EA')).toBeTruthy();
    expect(within(row).getByText(t.pop.staging)).toBeTruthy();
    expect(screen.queryByText(/생산창고의 적치 대기/)).toBeNull();

    expect((screen.getByRole('textbox', { name: t.pop.qtyLabel }) as HTMLInputElement).value).toBe(
      '100',
    );
    expect(
      screen.getByText(`${t.pop.leftHint('100 EA')}, ${t.pop.returnableHint('100 EA')}`),
    ).toBeTruthy();
    expect(submitButton(1)).toHaveProperty('disabled', false);

    expect(screen.queryByText('WO-SYN-0010')).toBeNull();
    const fields = screen
      .getAllByRole('textbox')
      .map((field) => field.getAttribute('aria-label') ?? '');
    expect(fields.some((label) => label.includes('W/O'))).toBe(false);
    expect(screen.queryByText(t.pop.byWorkOrderChip)).toBeNull();
  });

  it('US1-5 · SC-005 세 LOT 을 담고 수량을 적어 한 번에 보내면 한 건에 줄 셋이 나가고 목록이 빈다', async () => {
    const user = userEvent.setup();
    const { sent } = renderReturn({
      lookup: (lotNo) =>
        jsonResponse(
          lotNo === LOT_A
            ? lookupOf({ lotId: 501, lotNo })
            : lotNo === LOT_B
              ? lookupOf({ lotId: 502, lotNo, returnableQty: 150 })
              : lookupOf({
                  lotId: 503,
                  lotNo,
                  uom: { uomId: 2, uomCode: 'KG' },
                  returnableQty: 12.5,
                  issueWarehouse: { warehouseId: 32, warehouseName: 'H 생산창고' },
                }),
        ),
    });

    await scanLot(user, LOT_A);
    await pressKeys(user, '20');
    await scanLot(user, LOT_B);
    await pressKeys(user, '40');
    await scanLot(user, LOT_C);
    await pressKeys(user, '3.2');

    expect(within(table()).getByText(t.pop.otherWarehouse('H 생산창고'))).toBeTruthy();
    expect(screen.getByText(t.pop.sum(3, '60 EA · 3.2 KG'))).toBeTruthy();

    await user.click(submitButton(3));
    await screen.findByText(t.pop.doneIn(3, 'G 생산창고, H 생산창고'));

    const posts = sent.filter((each) => each.method === 'POST');
    expect(posts).toHaveLength(1);
    const post = posts[0];
    expect(post?.path).toBe('/production/material-returns');
    expect(post?.headers.get('X-Worker-No')).toBe(WORKER);
    expect(post?.headers.get('Idempotency-Key')).toBeTruthy();
    const body = post?.body as {
      businessDate: string;
      occurredAt: string;
      lines: Record<string, unknown>[];
    };
    expect(body.businessDate).toMatch(/^\d{4}-\d{2}-\d{2}$/u);
    expect(Number.isNaN(Date.parse(body.occurredAt))).toBe(false);
    expect(body.lines).toEqual([
      { lotId: 501, returnQty: 20 },
      { lotId: 502, returnQty: 40 },
      { lotId: 503, returnQty: 3.2 },
    ]);
    expect(screen.queryByRole('group', { name: t.pop.table.label })).toBeNull();
    expect(screen.getByText(t.pop.emptyHint)).toBeTruthy();
  });

  it('US1-2 경계 — 창고 전체(사람 위치 없는 생산창고)로 받아 적치 지시가 없으면 「PDA 로 적치하세요」 없이 받은 창고만 보인다', async () => {
    const user = userEvent.setup();
    renderReturn({
      lookup: (lotNo) =>
        jsonResponse(
          lookupOf({
            lotId: 511,
            lotNo,
            issueWarehouse: { warehouseId: 33, warehouseName: 'K 생산창고' },
          }),
        ),
      receive: (body) => jsonResponse(receivedOf(body, [], [511]), { status: 201 }),
    });

    await scanLot(user, LOT_A);
    await pressKeys(user, '6');
    await user.click(submitButton(1));

    const notice = await screen.findByText(t.pop.doneWhole(1, 'K 생산창고'));
    expect(notice.textContent).not.toContain('PDA');
    expect(screen.queryByText(t.pop.doneIn(1, 'K 생산창고'))).toBeNull();
  });

  it('US1-2 경계 — 적치 대기 줄과 창고 전체 줄이 섞이면 적치 안내는 적치 대기 창고에만 붙인다', () => {
    const line = (lotId: number, warehouseName: string) =>
      ({ lotId, issueWarehouse: { warehouseId: lotId, warehouseName } }) as Parameters<
        typeof doneTextOf
      >[0][number];
    const sent = [line(1, 'G 생산창고'), line(2, 'K 생산창고')];

    expect(doneTextOf(sent, [{ lotId: 1, putawayTaskId: 901 }, { lotId: 2 }], 2)).toBe(
      t.pop.doneMixed(2, 'K 생산창고', 'G 생산창고'),
    );
    expect(
      doneTextOf(
        sent,
        [
          { lotId: 1, putawayTaskId: 901 },
          { lotId: 2, putawayTaskId: 902 },
        ],
        2,
      ),
    ).toBe(t.pop.doneIn(2, 'G 생산창고, K 생산창고'));
    expect(doneTextOf(sent, [], 2)).toBe(t.pop.doneIn(2, 'G 생산창고, K 생산창고'));
  });

  it('#489 일부 넘긴 LOT 이 W/O 마다 응답 줄 둘로 나뉘어도 한 건 · 적치 대기 안내이고, 라벨 안내는 LOT 하나에 합친 수량이다', () => {
    const sent = [
      { lotId: 1, issueWarehouse: { warehouseId: 1, warehouseName: 'G 생산창고' } } as Parameters<
        typeof doneTextOf
      >[0][number],
    ];
    const split = [
      { lotId: 1, returnQty: 9, labelUnprinted: true, putawayTaskId: 901 },
      { lotId: 1, returnQty: 3, labelUnprinted: true, putawayTaskId: null },
    ];

    expect(returnedLotsOf(split)).toEqual([{ lotId: 1, qty: 12, labelUnprinted: true }]);
    expect(doneTextOf(sent, split, returnedLotsOf(split).length)).toBe(
      t.pop.doneIn(1, 'G 생산창고'),
    );
  });

  it('US1-5 같은 LOT 을 다시 스캔하면 새 줄을 만들지 않고 그 줄을 고른다', async () => {
    const user = userEvent.setup();
    renderReturn();

    await scanLot(user, LOT_A);
    await scanLot(user, LOT_B);
    await user.type(screen.getByRole('textbox', { name: t.pop.scanLabel }), `${LOT_A}{Enter}`);

    await waitFor(() => {
      const rows = within(table()).getAllByRole('row').slice(1);
      expect(rows).toHaveLength(2);
      expect(rows[0]?.getAttribute('aria-selected')).toBe('true');
    });
  });

  it('US1-3 반납 가능 초과는 화면이 먼저 막고, 서버 400 은 그때의 반납 가능 양(단위 붙여)으로 보이며 그 줄을 고른다', async () => {
    const user = userEvent.setup();
    const over = '출고된 양보다 많이 반납할 수 없습니다 (반납 가능 100)';
    renderReturn({
      lookup: (lotNo) => jsonResponse(lookupOf({ lotId: lotNo === LOT_A ? 501 : 502, lotNo })),
      receive: () =>
        jsonResponse(
          {
            errors: [{ scope: 'field', field: 'lines[0].returnQty', code: 'RANGE', message: over }],
          },
          { status: 400 },
        ),
    });

    await scanLot(user, LOT_A);
    await pressKeys(user, '101');
    expect(screen.getByText(t.pop.qtyOver('100 EA'))).toBeTruthy();
    expect(submitButton(1)).toHaveProperty('disabled', true);

    await user.click(screen.getByRole('button', { name: messages.popUniform.keypad.backspace }));
    await scanLot(user, LOT_B);
    await pressKeys(user, '5');
    await user.click(submitButton(2));

    await screen.findByText(t.reason.overReturnable('100 EA'));
    const rows = within(table()).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(2);
    expect(rows[0]?.getAttribute('aria-selected')).toBe('true');
  });

  it('서버 #1361 실적으로 쓴 양을 뺀 남은 양이 칸에 기본으로 들어가고 첫 키가 덮어쓰며, 수량 검사는 허용 10% 를 더한 반납 가능 양으로 한다', async () => {
    const user = userEvent.setup();
    renderReturn({
      lookup: (lotNo) => jsonResponse(lookupOf({ lotNo, suggestedQty: 20, returnableQty: 30 })),
    });

    await scanLot(user, LOT_A);

    const qty = screen.getByRole('textbox', { name: t.pop.qtyLabel }) as HTMLInputElement;
    expect(qty.value).toBe('20');
    expect(
      screen.getByText(`${t.pop.leftHint('20 EA')}, ${t.pop.returnableHint('30 EA')}`),
    ).toBeTruthy();

    await pressKeys(user, '25');
    expect(qty.value).toBe('25');
    expect(screen.queryByText(t.pop.qtyOver('30 EA'))).toBeNull();
    expect(submitButton(1)).toHaveProperty('disabled', false);

    await pressKeys(user, '0');
    expect(screen.getByText(t.pop.qtyOver('30 EA'))).toBeTruthy();
    expect(submitButton(1)).toHaveProperty('disabled', true);
  });

  it('서버 #1361 전 응답(남은 양 없음)이면 반납 가능 양만 보인다', async () => {
    const user = userEvent.setup();
    const before: Partial<ReturnType<typeof lookupOf>> = lookupOf();
    delete before.suggestedQty;
    renderReturn({ lookup: () => jsonResponse(before) });

    await scanLot(user, LOT_A);

    expect(screen.getByText(t.pop.returnableHint('100 EA'))).toBeTruthy();
    expect(screen.queryByText(t.pop.leftHint('100 EA'), { exact: false })).toBeNull();
  });

  it('서버 #1361 같은 W/O · 같은 품목 LOT 둘을 보내 뒤 줄이 남은 양을 넘으면(400) 그 줄을 고르고 그 줄에 남은 반납 가능 양으로 알린다', async () => {
    const user = userEvent.setup();
    const over = '실적으로 쓴 양을 빼고 남은 양보다 많이 반납할 수 없습니다 (반납 가능 5)';
    renderReturn({
      lookup: (lotNo) =>
        jsonResponse(
          lookupOf({
            lotId: lotNo === LOT_A ? 501 : 502,
            lotNo,
            suggestedQty: 20,
            returnableQty: 30,
          }),
        ),
      receive: () =>
        jsonResponse(
          {
            errors: [{ scope: 'field', field: 'lines[1].returnQty', code: 'RANGE', message: over }],
          },
          { status: 400 },
        ),
    });

    await scanLot(user, LOT_A);
    await pressKeys(user, '30');
    await scanLot(user, LOT_B);
    await pressKeys(user, '20');
    await user.click(submitButton(2));

    await screen.findByText(t.reason.overReturnable('5 EA'));
    const rows = within(table()).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(2);
    expect(rows[1]?.getAttribute('aria-selected')).toBe('true');
  });

  it('US1-4 반납 대상이 아닌 LOT 은 오류 코드의 문구를 스캔 칸 아래 빨간 줄로 보인다', async () => {
    const user = userEvent.setup();
    renderReturn({
      lookup: () =>
        jsonResponse(
          {
            errors: [
              {
                field: 'lotNo',
                scope: 'field',
                code: 'NOT_RETURNABLE',
                message: '반납할 수 있는 자재 LOT 이 아닙니다',
              },
            ],
          },
          { status: 400 },
        ),
    });

    await user.type(
      screen.getByRole('textbox', { name: t.pop.scanLabel }),
      'SYN-NOT-ISSUED{Enter}',
    );

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe(t.reason.NOT_RETURNABLE);
    expect(screen.queryByRole('group', { name: t.pop.table.label })).toBeNull();
  });

  it('오프라인이면 보낼 대기열에 넣고 목록을 비우며, 연결되면 같은 멱등 키로 보낸다', async () => {
    const user = userEvent.setup();
    const { sent } = renderReturn();

    await scanLot(user, LOT_A);
    await pressKeys(user, '20');
    setOnline(false);
    await user.click(submitButton(1));

    await screen.findByText(t.pop.queued);
    expect(screen.getByText(t.pop.pending(1))).toBeTruthy();
    expect(sent.filter((each) => each.method === 'POST')).toHaveLength(0);
    const queued = JSON.parse(
      globalThis.localStorage.getItem('omf-mes.pop-material-return.outbox') ?? '[]',
    ) as { idempotencyKey: string }[];
    expect(queued).toHaveLength(1);

    setOnline(true);
    globalThis.dispatchEvent(new Event('online'));

    await waitFor(() => {
      expect(sent.filter((each) => each.method === 'POST')).toHaveLength(1);
    });
    const post = sent.find((each) => each.method === 'POST');
    expect(post?.headers.get('Idempotency-Key')).toBe(queued[0]?.idempotencyKey);
    await waitFor(() => {
      expect(screen.queryByText(t.pop.pending(1))).toBeNull();
    });
  });

  it('F-09 「반납 가능」이 꺼진 단말(화면 정책에 P-01-03 없음)은 주소로 들어와도 화면을 세우지 않고 홈으로 보낸다', async () => {
    renderReturn({ screenCodes: ['P-01-01', 'P-01-02'] });

    await waitFor(() => {
      expect(screen.queryByRole('main', { name: t.title })).toBeNull();
    });
    expect(screen.queryByRole('textbox', { name: t.pop.scanLabel })).toBeNull();
  });

  it('F-09 화면 정책에 P-01-03 이 있으면 그대로 선다', async () => {
    renderReturn({ screenCodes: ['P-01-02', 'P-01-03'] });

    expect(await screen.findByRole('textbox', { name: t.pop.scanLabel })).toBeTruthy();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.getByRole('main', { name: t.title })).toBeTruthy();
  });

  it('F-09 정책을 모르는데 서버가 403 이면 스캔 · W/O 로 찾기 모두 「이 단말에는 … 권한이 없습니다」(연결 문구 아님)', async () => {
    const user = userEvent.setup();
    renderReturn({ forbidden: true });

    await user.type(screen.getByRole('textbox', { name: t.pop.scanLabel }), 'SYN-ANY{Enter}');
    expect((await screen.findByRole('alert')).textContent).toBe(t.pop.forbidden);

    await user.click(screen.getByRole('button', { name: t.pop.byWorkOrder }));
    const dialog = await screen.findByRole('dialog', { name: t.findByWo.title });
    expect(await within(dialog).findByText(t.pop.forbidden)).toBeTruthy();
    expect(within(dialog).queryByText(t.findByWo.loadFailed)).toBeNull();
  });
});
