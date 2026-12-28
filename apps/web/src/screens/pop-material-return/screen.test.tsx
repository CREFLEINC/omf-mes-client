import { messages } from '@omf-mes/i18n';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SCAN_TIMEOUT_MS } from '../../patterns/pop-scan-timeout';
import { popWorkWarehouse } from '../../patterns/pop-work-warehouse';
import { rememberPopViewMode } from '../../patterns/pop-view-mode';
import type { ReturnLabelLot, ReturnLabelResult } from './return-label-print';
import { jsonResponse } from '../../test/api-harness';
import { doneTextOf, returnedLotsOf } from './result-text';
import { WORKER, lookupOf, pressKeys, renderReturn, scanLot } from './test-kit';

const printLabels = vi.hoisted(() =>
  vi.fn((lots: readonly ReturnLabelLot[]): Promise<ReturnLabelResult[]> =>
    Promise.resolve(lots.map((each) => ({ lotId: each.lotId, outcome: 'printed', message: null }))),
  ),
);

vi.mock('./return-label-print', () => ({
  RETURN_REISSUE_REASON: 'RETURN',
  useReturnLabelPrint: () => ({ print: printLabels, isPrinting: false }),
}));

const t = messages.materialReturn;
const LOT_A = 'SYN-M00000220261120000031';
const LOT_B = 'SYN-M00000220261127000039';
const LOT_C = 'SYN-M00000220261121000012';

const setOnline = (value: boolean): void => {
  Object.defineProperty(globalThis.navigator, 'onLine', { value, configurable: true });
};

beforeEach(() => {
  globalThis.localStorage.clear();
  rememberPopViewMode('pop');
  setOnline(true);
  printLabels.mockClear();
});

afterEach(() => {
  setOnline(true);
  popWorkWarehouse.rememberDefault(null);
  popWorkWarehouse.clear();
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
    expect(screen.getByText(t.pop.sum(3, '60 EA, 3.2 KG'))).toBeTruthy();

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

  it('오프라인에서 저장한 반납은 창고를 변경한 뒤에도 작업한 창고로 보낸다', async () => {
    const user = userEvent.setup();
    popWorkWarehouse.choose(31, WORKER);
    const { sent } = renderReturn();

    await scanLot(user, LOT_A);
    await pressKeys(user, '20');
    setOnline(false);
    await user.click(submitButton(1));
    await screen.findByText(t.pop.queued);

    popWorkWarehouse.choose(22, WORKER);
    setOnline(true);
    globalThis.dispatchEvent(new Event('online'));

    await waitFor(() => {
      expect(sent.filter((each) => each.method === 'POST')).toHaveLength(1);
    });
    expect(sent.find((each) => each.method === 'POST')?.headers.get('X-Warehouse-Id')).toBe('31');
  });

  it('기본 창고에서 저장한 반납도 작업한 창고로 보낸다', async () => {
    const user = userEvent.setup();
    popWorkWarehouse.rememberDefault(32);
    const { sent } = renderReturn();

    await scanLot(user, LOT_A);
    await pressKeys(user, '20');
    setOnline(false);
    await user.click(submitButton(1));
    await screen.findByText(t.pop.queued);

    popWorkWarehouse.rememberDefault(31);
    setOnline(true);
    globalThis.dispatchEvent(new Event('online'));

    await waitFor(() => {
      expect(sent.filter((each) => each.method === 'POST')).toHaveLength(1);
    });
    expect(sent.find((each) => each.method === 'POST')?.headers.get('X-Warehouse-Id')).toBe('32');
  });

  it('창고를 선택하지 않고 한 반납은 기본 창고로 보낸다', async () => {
    const user = userEvent.setup();
    const { sent } = renderReturn();

    await scanLot(user, LOT_A);
    await pressKeys(user, '20');
    await user.click(submitButton(1));

    await waitFor(() => {
      expect(sent.filter((each) => each.method === 'POST')).toHaveLength(1);
    });
    expect(sent.find((each) => each.method === 'POST')?.headers.get('X-Warehouse-Id')).toBe(
      'default',
    );
  });
});

describe('P-01-03 반납 입고 — 생산 POP 반납 라벨(#2772)', () => {
  const pendingLookup = () =>
    jsonResponse(
      lookupOf({ lotId: 501, returnableQty: 4000, suggestedQty: 100, fieldReturnPendingQty: 3560 }),
    );

  it('스캔하면 생산 POP 반납 수량을 채우고 그렇다고 안내한다', async () => {
    const user = userEvent.setup();
    renderReturn({ lookup: pendingLookup });

    await scanLot(user, LOT_A);

    expect((screen.getByRole('textbox', { name: t.pop.qtyLabel }) as HTMLInputElement).value).toBe(
      '3560',
    );
    expect(
      screen.getByText(`${t.pop.fieldReturnHint('3,560 EA')}, ${t.pop.returnableHint('4,000 EA')}`),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: t.pop.fillFieldReturn('3,560 EA') })).toBeTruthy();
  });

  it('수량을 고쳐 받으면 받은 수량으로 라벨을 다시 내는 창이 뜬다', async () => {
    const user = userEvent.setup();
    renderReturn({ lookup: pendingLookup });

    await scanLot(user, LOT_A);
    await pressKeys(user, '3000');
    await user.click(submitButton(1));

    const dialog = await screen.findByRole('dialog', { name: t.relabel.title });
    await user.click(within(dialog).getByRole('button', { name: t.relabel.print }));
    await waitFor(() => expect(printLabels).toHaveBeenCalledTimes(1));
    expect(printLabels.mock.calls[0]?.[0]).toEqual([
      { lotId: 501, lotNo: LOT_A, itemCode: 'SYN-A100', itemName: '합성 볼트 M4×10', qty: 3000 },
    ]);
    expect(await screen.findByText(t.relabel.printed(1))).toBeTruthy();
  });

  it('반납 수량 그대로 받으면 재발행 창은 뜨지 않는다', async () => {
    const user = userEvent.setup();
    renderReturn({ lookup: pendingLookup });

    await scanLot(user, LOT_A);
    await user.click(submitButton(1));

    await screen.findByText(t.pop.doneIn(1, 'G 생산창고'));
    expect(screen.queryByRole('dialog', { name: t.relabel.title })).toBeNull();
    expect(printLabels).not.toHaveBeenCalled();
  });
});

describe('P-01-03 반납 입고 — 연속 스캔', () => {
  const scanWords = messages.popUniform.scan;
  const typeScan = (user: ReturnType<typeof userEvent.setup>, lotNo: string): Promise<void> =>
    user.type(screen.getByRole('textbox', { name: t.pop.scanLabel }), `${lotNo}{Enter}`);

  it('조회 중에 들어온 스캔도 순서대로 담고, 없는 LOT 은 번호로 알린다', async () => {
    const user = userEvent.setup();
    let release = (): void => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { sent } = renderReturn({
      lookup: async (lotNo) => {
        if (lotNo === LOT_A) await held;

        return lotNo === LOT_B
          ? jsonResponse({ code: 'NOT_FOUND', message: '없음' }, { status: 404 })
          : jsonResponse(lookupOf({ lotId: lotNo === LOT_A ? 501 : 503, lotNo }));
      },
    });

    for (const lotNo of [LOT_A, LOT_B, LOT_B, LOT_C]) await typeScan(user, lotNo);
    release();

    await waitFor(() => {
      expect(submitButton(2)).toHaveProperty('disabled', false);
    });
    expect(sent.map((each) => each.search.get('lotNo'))).toEqual([LOT_A, LOT_B, LOT_C]);
    expect(screen.getByText(scanWords.missed(1, LOT_B))).toBeTruthy();

    await user.click(submitButton(2));
    await waitFor(() => {
      expect(sent.at(-1)?.body).toMatchObject({ lines: [{ lotId: 501 }, { lotId: 503 }] });
    });
  });

  it('응답이 없으면 조회를 끊고 남은 번호를 모두 알린 뒤 다시 스캔을 받는다', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      let isSilent = true;
      renderReturn({
        lookup: (lotNo) =>
          isSilent ? new Promise(() => undefined) : jsonResponse(lookupOf({ lotId: 502, lotNo })),
      });

      await typeScan(user, LOT_A);
      await typeScan(user, LOT_B);
      await act(() => vi.advanceTimersByTimeAsync(SCAN_TIMEOUT_MS));
      expect(await screen.findByText(scanWords.missed(2, `${LOT_A}, ${LOT_B}`))).toBeTruthy();

      isSilent = false;
      await typeScan(user, LOT_B);
      await waitFor(() => {
        expect(submitButton(1)).toHaveProperty('disabled', false);
      });
      expect(screen.getByText(scanWords.missed(1, LOT_A))).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });
});
