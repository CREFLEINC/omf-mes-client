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
 * P-01-01 P/O → 발주 품목 체크 → 출력(사용자 지시 2026-11-30 · 서버 #1180~#1182 · 안 B 세 칸 2026-12-01).
 * 왼쪽은 공급사 · 발주번호 · 발주일 · 납기 · 품목 · 미출력 한 표(공급사 칸과 P/O 칸을 합침), 가운데는 고른 P/O 의
 * 발주 품목(체크 · [전체 선택]), 오른쪽은 줄을 눌러 연 그 품목의 LOT 탭. 두 표의 체크는 한쪽만.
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

    /* 왼쪽 칸 머리는 탭 [P/O | 공급사] — 처음은 P/O. */
    const views = await screen.findByRole('tablist', { name: tpo.viewLabel });
    expect(within(views).getByRole('tab', { name: tpo.title })).toHaveAttribute(
      'aria-selected',
      'true',
    );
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

  it('P/O 를 고르면 발주 품목 표 — [전체 선택]이 찍을 품목만 체크하고 작업 줄이 「품목 N건 라벨 N장 발행」으로 켜진다', async () => {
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
    expect(screen.getByRole('button', { name: t.bar.issueLines(2, 5) })).toBeEnabled();
    expect(screen.getByRole('button', { name: tpo.selectAll })).toBeDisabled();

    await user.click(first);
    expect(screen.getByRole('button', { name: t.bar.issueLines(1, 2) })).toBeEnabled();

    await user.click(screen.getByRole('button', { name: t.bar.clear }));
    expect(screen.getByRole('button', { name: t.bar.issueIdle })).toBeDisabled();
  });

  it('발행을 누르면 체크한 라인마다 그 라인 몫만 받아 미리 보기를 연다', async () => {
    const user = userEvent.setup();
    const { sent } = renderLabelScreen(withPos());

    await openPo(user);
    await user.click(await screen.findByRole('button', { name: tpo.selectAll }));
    await user.click(screen.getByRole('button', { name: t.bar.issueLines(2, 5) }));

    expect(await screen.findByRole('button', { name: t.preview.print(5) })).toBeInTheDocument();
    const asked = sentTo(sent, '/logistics/material-lots');
    expect(asked.map((each) => each.search.get('purchaseOrderLineId'))).toEqual(['7101', '7102']);
    expect(asked.every((each) => each.search.get('tab') === 'UNPRINTED')).toBe(true);
    expect(asked.map((each) => each.search.get('itemId'))).toEqual(['8601', '8603']);
  });

  it('발주 품목을 찍은 결과는 오른쪽 칸에 P/O 이름으로 보이고, [확인]하면 연 품목의 LOT 탭이 돌아온다', async () => {
    const user = userEvent.setup();
    renderLabelScreen(withPos());

    await openPo(user);
    const box = await lineBox('SYN-ITEM-01', 3);
    await user.click(box.closest('tr')?.querySelector('td:nth-child(3)') as HTMLElement);
    await screen.findByRole('tablist', { name: tp.tabsLabel });
    await user.click(screen.getByRole('button', { name: tpo.selectAll }));
    await user.click(screen.getByRole('button', { name: t.bar.issueLines(2, 5) }));
    const dialog = await screen.findByRole('dialog', { name: t.preview.title });
    await user.click(within(dialog).getByRole('button', { name: t.preview.print(5) }));

    /* 셸 인쇄 통로가 없는 시험 단말이라 첫 묶음에서 멈춘다 — 결과 표가 [확인]까지 남는다. */
    expect(
      await screen.findByRole('heading', { name: tpo.resultTitle('SYN-PO-07') }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('tablist', { name: tp.tabsLabel })).toBeNull();
    expect(screen.getByRole('group', { name: tpo.linesTitle('SYN-PO-07') })).toBeInTheDocument();

    await user.click(await screen.findByRole('button', { name: t.bar.confirm }));
    expect(await screen.findByRole('tablist', { name: tp.tabsLabel })).toBeInTheDocument();
  });

  it('줄을 누르면 오른쪽 칸에 그 품목의 LOT 탭이 열리고 발주 품목 표는 남는다 — 연 줄을 다시 누르면 닫힌다', async () => {
    const user = userEvent.setup();
    renderLabelScreen(withPos());

    await openPo(user);
    const row = (await lineBox('SYN-ITEM-01', 3)).closest('tr') as HTMLElement;
    await user.click(row.querySelector('td:nth-child(3)') as HTMLElement);

    expect(await screen.findByRole('tablist', { name: tp.tabsLabel })).toBeInTheDocument();
    /* 발주 품목 표는 그대로 — 연 줄만 표시된다. */
    expect(screen.getByRole('group', { name: tpo.linesTitle('SYN-PO-07') })).toBeInTheDocument();
    expect(row).toHaveAttribute('aria-current', 'true');
    /* 줄을 눌러도 체크는 바뀌지 않는다 — 고르기는 체크 칸만. */
    expect(await lineBox('SYN-ITEM-01', 3)).toHaveAttribute('aria-checked', 'false');

    /* 다른 줄을 누르면 오른쪽만 바뀐다. */
    const other = (await lineBox('SYN-ITEM-03', 2)).closest('tr') as HTMLElement;
    await user.click(other.querySelector('td:nth-child(3)') as HTMLElement);
    expect(await screen.findByRole('heading', { name: /SYN-ITEM-03/u })).toBeInTheDocument();
    expect(other).toHaveAttribute('aria-current', 'true');
    expect(row).not.toHaveAttribute('aria-current');

    await user.click(other.querySelector('td:nth-child(3)') as HTMLElement);
    expect(await screen.findByText(tc.pickItem)).toBeInTheDocument();
    expect(screen.queryByRole('tablist', { name: tp.tabsLabel })).toBeNull();
  });

  it('두 표의 체크는 한쪽만 — LOT 을 체크하면 발주 품목 체크가 풀리고, 작업 줄 이름이 찍을 쪽을 따라 바뀐다', async () => {
    const user = userEvent.setup();
    renderLabelScreen(withPos());

    await openPo(user);
    const box = await lineBox('SYN-ITEM-01', 3);
    await user.click(box.closest('tr')?.querySelector('td:nth-child(3)') as HTMLElement);
    const lots = await screen.findByRole('group', { name: tp.tabs.UNPRINTED });
    const lotBox = (await within(lots).findAllByRole('checkbox'))[0] as HTMLElement;

    await user.click(box);
    expect(screen.getByRole('button', { name: t.bar.issueLines(1, 3) })).toBeEnabled();

    await user.click(lotBox);
    expect(box).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByRole('button', { name: t.bar.issue(1) })).toBeEnabled();

    await user.click(box);
    expect(lotBox).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByRole('button', { name: t.bar.issueLines(1, 3) })).toBeEnabled();

    /* 발행 단위는 아래 작업 줄 한 곳에만 있다. */
    const bar = screen.getByRole('region', { name: t.bar.label });
    expect(within(bar).getByRole('combobox', { name: t.bar.unit.label })).toBeInTheDocument();
    expect(screen.getAllByRole('combobox', { name: t.bar.unit.label })).toHaveLength(1);
  });

  it('발주 품목 표는 선택 · 품목코드 · 품목명 · 미출력 — 발주 · 남음은 연 줄의 LOT 칸 머리 아래에 라인 단위로, 라인 단위가 다르면 「단위 다름」 칩에 체크 칸이 꺼진다', async () => {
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
    const lines = screen.getByRole('group', { name: tpo.linesTitle('SYN-PO-07') });
    expect(
      within(lines)
        .getAllByRole('columnheader')
        .map((each) => each.textContent),
    ).toEqual([
      tpo.lineColumns.check,
      tpo.lineColumns.itemCode,
      tpo.lineColumns.itemName,
      tpo.lineColumns.unprinted,
    ]);

    const sameUnit = (await lineBox('SYN-ITEM-01', 3)).closest('tr') as HTMLElement;
    expect(within(sameUnit).queryByText(tpo.unitMismatch)).toBeNull();
    await user.click(sameUnit.querySelector('td:nth-child(3)') as HTMLElement);
    expect((await screen.findByText(tpo.lineColumns.ordered)).parentElement).toHaveTextContent(
      '300 EA',
    );

    const otherUnit = within(lines).getByText('SYN-ITEM-03').closest('tr') as HTMLElement;
    expect(within(otherUnit).getByText(tpo.unitMismatch)).toBeInTheDocument();
    expect(within(otherUnit).queryByRole('checkbox')).toBeNull();
    await user.click(otherUnit.querySelector('td:nth-child(3)') as HTMLElement);
    await screen.findByRole('heading', { name: /SYN-ITEM-03/u });
    expect(screen.getByText(tpo.lineColumns.ordered).parentElement).toHaveTextContent('100 BOX');
    expect(screen.getByText(tpo.lineColumns.remaining).parentElement).toHaveTextContent('100 BOX');

    /* [전체 선택]은 찍을 수 있는 줄만 — 3장. */
    await user.click(screen.getByRole('button', { name: tpo.selectAll }));
    expect(screen.getByRole('button', { name: t.bar.issueLines(1, 3) })).toBeEnabled();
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
    await user.click(screen.getByRole('button', { name: t.bar.issueLines(2, 5) }));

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
    /* 옛 서버에는 P/O 가 없으니 왼쪽 칸 탭도 없다. */
    expect(screen.queryByRole('tablist', { name: tpo.viewLabel })).toBeNull();
  });
});

describe('P/O 없이 들어온 자재 — 공급사 → 품목 → 수동 생성(사용자 지시 2026-12-01)', () => {
  it('[공급사] 탭은 공급사 칸 → 품목 표 — 품목을 고르면 [자재 관리 LOT 생성]으로 수동으로 만든다', async () => {
    const user = userEvent.setup();
    const { sent } = renderLabelScreen(withPos());

    const views = await screen.findByRole('tablist', { name: tpo.viewLabel });
    await user.click(within(views).getByRole('tab', { name: tc.suppliers }));
    expect(within(views).getByRole('tab', { name: tc.suppliers })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.queryByRole('group', { name: tpo.title })).toBeNull();

    const suppliers = await screen.findByRole('list', { name: tc.suppliers });
    await user.click(within(suppliers).getByRole('button', { name: /합성 공급사 가/u }));
    const items = await screen.findByRole('group', { name: tc.items });
    await user.click(await within(items).findByRole('button', { name: 'SYN-ITEM-03' }));

    expect(await screen.findByRole('tablist', { name: tp.tabsLabel })).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: t.work.create }));
    expect(await screen.findByRole('dialog', { name: t.batch.title })).toBeInTheDocument();
    expect(sentTo(sent, '/logistics/material-lot-suppliers')).not.toHaveLength(0);
  });

  it('[P/O] 탭으로 돌아오면 고른 공급사 · 품목은 풀리고 P/O 표가 다시 보인다', async () => {
    const user = userEvent.setup();
    renderLabelScreen(withPos());

    const views = await screen.findByRole('tablist', { name: tpo.viewLabel });
    await user.click(within(views).getByRole('tab', { name: tc.suppliers }));
    const suppliers = await screen.findByRole('list', { name: tc.suppliers });
    await user.click(within(suppliers).getByRole('button', { name: /합성 공급사 가/u }));
    await screen.findByRole('group', { name: tc.items });

    await user.click(within(views).getByRole('tab', { name: tpo.title }));
    expect(await poButton('SYN-PO-07')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByRole('list', { name: tc.suppliers })).toBeNull();
    expect(screen.getByText(tpo.pickPo)).toBeInTheDocument();
  });

  it('P/O 가 없으면 빈 칸에 안내와 [공급사에서 찾기] — 누르면 공급사 칸으로 간다', async () => {
    const user = userEvent.setup();
    renderLabelScreen(withPos({ purchaseOrders: [] }));

    expect(await screen.findByText(tpo.empty)).toBeInTheDocument();
    expect(screen.getByText(tpo.noPoHint)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: tpo.toSuppliers }));

    expect(await screen.findByRole('list', { name: tc.suppliers })).toBeInTheDocument();
    expect(
      within(screen.getByRole('tablist', { name: tpo.viewLabel })).getByRole('tab', {
        name: tc.suppliers,
      }),
    ).toHaveAttribute('aria-selected', 'true');
  });
});
