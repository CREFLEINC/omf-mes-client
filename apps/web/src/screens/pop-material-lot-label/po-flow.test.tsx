import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  HARNESS_NOW,
  PLANT_ID,
  group,
  lot,
  renderLabelScreen,
  sentTo,
  type HarnessOptions,
} from './screen-harness';

/**
 * P-01-01 P/O → 발주 품목 체크 → 출력(사용자 지시 2026-11-30 · 서버 #1180~#1182).
 * 왼쪽은 공급사 · 발주번호 · 발주일 · 납기 · 품목 · 미출력 한 표(공급사 칸과 P/O 칸을 합침), 오른쪽은 고른 P/O 의
 * 발주 품목(체크 · [전체 선택]). 줄을 누르면 그 품목의 LOT 탭이 열린다.
 * P/O 경로가 없는 옛 서버면(404) 옛 세 칸(공급사 칸 → 품목 표)이다.
 */

const t = messages.popMaterialLotLabel;
const tp = t.precreate;
const tc = tp.threeCols;
const tpo = tp.po;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(HARNESS_NOW);
  localStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
});

const ROLL = { uomId: 8403, uomCode: '롤', uomName: '롤', count: 10, qtyPerPackage: 10 };

/** 공급사 가에 품목 둘(가 · 다) · P/O 둘 — SYN-PO-07(가 3장 · 다 2장 만들 몫), SYN-PO-08(가, 몫 없음). */
const withPos = (over: Partial<HarnessOptions> = {}): HarnessOptions => ({
  groups: [
    group([lot(9001), lot(9002)]),
    group([], { itemId: 8603, itemCode: 'SYN-ITEM-03', itemName: '합성 품목 다' }),
  ],
  shares: {
    '8201:8601': { creatable: 0, lotQty: 100, package: ROLL },
    '8201:8603': { creatable: 0, lotQty: 50, package: null },
  },
  purchaseOrders: [
    {
      purchaseOrderId: 7001,
      purchaseOrderNo: 'SYN-PO-07',
      supplierId: 8201,
      orderDate: '2026-11-24',
      expectedReceiptDate: '2026-11-28',
      lines: [
        {
          purchaseOrderLineId: 7101,
          lineNo: 1,
          itemId: 8601,
          orderedQty: 300,
          receivedQty: 0,
          creatable: 3,
        },
        {
          purchaseOrderLineId: 7102,
          lineNo: 2,
          itemId: 8603,
          orderedQty: 100,
          receivedQty: 0,
          creatable: 2,
        },
      ],
    },
    {
      purchaseOrderId: 7002,
      purchaseOrderNo: 'SYN-PO-08',
      supplierId: 8201,
      orderDate: '2026-11-20',
      expectedReceiptDate: null,
      lines: [
        {
          purchaseOrderLineId: 7103,
          lineNo: 1,
          itemId: 8601,
          orderedQty: 100,
          receivedQty: 100,
          creatable: 0,
        },
      ],
    },
  ],
  ...over,
});

const poButton = async (poNo: string): Promise<HTMLElement> =>
  within(await screen.findByRole('group', { name: tpo.title })).findByRole('button', {
    name: poNo,
  });

const lineBox = async (itemCode: string, unprinted: number): Promise<HTMLElement> =>
  screen.findByRole('checkbox', { name: tpo.lineName(itemCode, unprinted) });

const openPo = async (user: ReturnType<typeof userEvent.setup>, poNo = 'SYN-PO-07') => {
  await user.click(await poButton(poNo));
  await screen.findByRole('heading', { name: tpo.linesTitle(poNo) });
};

describe('P/O → 발주 품목 체크 → 출력', () => {
  it('왼쪽은 공급사 · 발주번호 · 발주일 · 납기 · 품목 · 미출력 한 표다 — 공급사 칸은 따로 없다', async () => {
    const { sent } = renderLabelScreen(withPos());

    expect(await screen.findByRole('heading', { name: tpo.title })).toBeInTheDocument();
    expect(
      within(await screen.findByRole('group', { name: tpo.title }))
        .getAllByRole('columnheader')
        .map((each) => each.textContent),
    ).toEqual([
      tpo.columns.supplier,
      tpo.columns.poNo,
      tpo.columns.orderDate,
      tpo.columns.dueDate,
      tpo.columns.lines,
      tpo.columns.unprinted,
    ]);
    const row = (await poButton('SYN-PO-07')).closest('tr') as HTMLElement;
    expect(
      within(row)
        .getAllByRole('cell')
        .map((each) => each.textContent),
    ).toEqual(['합성 공급사 가', 'SYN-PO-07', '11-24', '11-28', '2', '5']);
    const idle = (await poButton('SYN-PO-08')).closest('tr') as HTMLElement;
    expect(
      within(idle)
        .getAllByRole('cell')
        .map((each) => each.textContent),
    ).toEqual(['합성 공급사 가', 'SYN-PO-08', '11-20', '—', '1', '—']);

    const asked = sentTo(sent, '/logistics/material-lot-purchase-orders')[0];
    expect(asked?.search.get('plantId')).toBe(String(PLANT_ID));
    /* 공급사로 거르지 않는다 — 공장의 남은 P/O 전부. 공급사 칸 · 옛 품목 표도 부르지 않는다. */
    expect(asked?.search.has('supplierId')).toBe(false);
    expect(screen.queryByRole('list', { name: tc.suppliers })).toBeNull();
    expect(sentTo(sent, '/logistics/material-lot-suppliers')).toHaveLength(0);
    expect(sentTo(sent, '/logistics/material-lot-pairs')).toHaveLength(0);
    expect(sentTo(sent, '/logistics/material-lots')).toHaveLength(0);
    expect(screen.getByText(tpo.pickPo)).toBeInTheDocument();
  });

  it('P/O 를 고르면 발주 품목 표 — [전체 선택]이 찍을 품목만 체크하고 작업 줄이 「라벨 N장 발행」으로 켜진다', async () => {
    const user = userEvent.setup();
    renderLabelScreen(withPos());

    await openPo(user);
    const first = await lineBox('SYN-ITEM-01', 3);
    const second = await lineBox('SYN-ITEM-03', 2);
    expect(first).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByRole('button', { name: t.bar.issueIdle })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: tpo.selectAll }));
    expect(first).toHaveAttribute('aria-checked', 'true');
    expect(second).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('button', { name: t.bar.issue(5) })).toBeEnabled();
    expect(screen.getByRole('button', { name: tpo.selectAll })).toBeDisabled();

    await user.click(first);
    expect(screen.getByRole('button', { name: t.bar.issue(2) })).toBeEnabled();

    await user.click(screen.getByRole('button', { name: t.bar.clear }));
    expect(screen.getByRole('button', { name: t.bar.issueIdle })).toBeDisabled();
  });

  it('발행을 누르면 체크한 라인마다 그 라인 몫만 받아 미리 보기를 연다', async () => {
    const user = userEvent.setup();
    const { sent } = renderLabelScreen(withPos());

    await openPo(user);
    await user.click(await screen.findByRole('button', { name: tpo.selectAll }));
    await user.click(screen.getByRole('button', { name: t.bar.issue(5) }));

    expect(await screen.findByRole('button', { name: t.preview.print(5) })).toBeInTheDocument();
    const asked = sentTo(sent, '/logistics/material-lots');
    expect(asked.map((each) => each.search.get('purchaseOrderLineId'))).toEqual(['7101', '7102']);
    expect(asked.every((each) => each.search.get('tab') === 'UNPRINTED')).toBe(true);
    expect(asked.map((each) => each.search.get('itemId'))).toEqual(['8601', '8603']);
  });

  it('줄을 누르면 그 품목의 LOT 탭이 열리고 [P/O 품목으로]가 발주 품목 표로 돌아간다', async () => {
    const user = userEvent.setup();
    renderLabelScreen(withPos());

    await openPo(user);
    const box = await lineBox('SYN-ITEM-01', 3);
    await user.click(box.closest('tr')?.querySelector('td:nth-child(3)') as HTMLElement);

    expect(await screen.findByRole('tablist', { name: tp.tabsLabel })).toBeInTheDocument();
    /* 줄을 눌러도 체크는 바뀌지 않는다 — 고르기는 체크 칸만. */
    await user.click(screen.getByRole('button', { name: tpo.backToLines('SYN-PO-07') }));
    expect(await lineBox('SYN-ITEM-01', 3)).toHaveAttribute('aria-checked', 'false');
  });

  it('발주 · 남음은 라인 단위로 적고, 라인 단위가 품목 기본 단위와 다르면 「단위 다름」 칩에 체크 칸이 꺼진다', async () => {
    const user = userEvent.setup();
    const base = withPos();
    const orders = base.purchaseOrders ?? [];
    const first = orders[0];
    if (first === undefined) throw new Error('P/O 없음');
    renderLabelScreen({
      ...base,
      purchaseOrders: [
        {
          ...first,
          lines: first.lines.map((line) =>
            line.purchaseOrderLineId === 7102 ? { ...line, uomCode: 'BOX' } : line,
          ),
        },
        ...orders.slice(1),
      ],
    });

    /* 왼쪽 표의 미출력도 만들 수 있는 몫만 — 단위가 다른 라인(2장)은 빠진다. */
    const poRow = (await poButton('SYN-PO-07')).closest('tr') as HTMLElement;
    expect(within(poRow).getAllByRole('cell').at(-1)).toHaveTextContent('3');

    await openPo(user);
    const sameUnit = (await lineBox('SYN-ITEM-01', 3)).closest('tr') as HTMLElement;
    expect(within(sameUnit).getAllByRole('cell')[3]).toHaveTextContent('300 EA');
    expect(within(sameUnit).queryByText(tpo.unitMismatch)).toBeNull();

    const lines = screen.getByRole('group', { name: tpo.linesTitle('SYN-PO-07') });
    const otherUnit = within(lines).getByText('SYN-ITEM-03').closest('tr') as HTMLElement;
    expect(within(otherUnit).getAllByRole('cell')[3]).toHaveTextContent('100 BOX');
    expect(within(otherUnit).getAllByRole('cell')[4]).toHaveTextContent('100 BOX');
    expect(within(otherUnit).getByText(tpo.unitMismatch)).toBeInTheDocument();
    expect(within(otherUnit).queryByRole('checkbox')).toBeNull();

    /* [전체 선택]은 찍을 수 있는 줄만 — 3장. */
    await user.click(screen.getByRole('button', { name: tpo.selectAll }));
    expect(screen.getByRole('button', { name: t.bar.issue(3) })).toBeEnabled();
  });

  it('LOT 을 모으다 실패하면 알리고 P/O 표 · 발주 품목 표를 다시 받는다', async () => {
    const user = userEvent.setup();
    const { sent } = renderLabelScreen(
      withPos({
        lotsFail: {
          status: 400,
          body: {
            errors: [
              {
                scope: 'field',
                field: 'purchaseOrderLineId',
                code: 'INVALID',
                message: 'P/O 라인을 확인해 주세요',
              },
            ],
          },
        },
      }),
    );

    await openPo(user);
    await user.click(await screen.findByRole('button', { name: tpo.selectAll }));
    const linesBefore = sentTo(sent, '/logistics/material-lot-purchase-order-lines').length;
    const ordersBefore = sentTo(sent, '/logistics/material-lot-purchase-orders').length;
    await user.click(screen.getByRole('button', { name: t.bar.issue(5) }));

    expect(await screen.findByText(tpo.collectFailed)).toBeInTheDocument();
    await waitFor(() =>
      expect(sentTo(sent, '/logistics/material-lot-purchase-order-lines').length).toBeGreaterThan(
        linesBefore,
      ),
    );
    expect(sentTo(sent, '/logistics/material-lot-purchase-orders').length).toBeGreaterThan(
      ordersBefore,
    );
    /* 미리 보기는 열리지 않는다. */
    expect(screen.queryByRole('button', { name: t.preview.print(5) })).toBeNull();
  });

  it('서버에 P/O 경로가 없으면(404) 옛 세 칸(공급사 칸 → 품목 표)이다', async () => {
    const user = userEvent.setup();
    const { sent } = renderLabelScreen(withPos({ purchaseOrders: undefined }));

    const suppliers = await screen.findByRole('list', { name: tc.suppliers });
    await user.click(within(suppliers).getByRole('button', { name: /합성 공급사 가/u }));

    expect(await screen.findByRole('group', { name: tc.items })).toBeInTheDocument();
    await waitFor(() => expect(sentTo(sent, '/logistics/material-lot-pairs')).not.toHaveLength(0));
    expect(screen.queryByRole('group', { name: tpo.title })).toBeNull();
  });
});
