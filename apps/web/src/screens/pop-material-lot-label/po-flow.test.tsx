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

/** 가운데 발주 품목 칸 — 줄을 열면 오른쪽 LOT 칸에도 [전체 선택]이 있어 칸 안에서 찾는다. */
const linesPane = (poNo = 'SYN-PO-07'): HTMLElement =>
  screen.getByRole('region', { name: tpo.linesTitle(poNo) });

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

  it('P/O 를 고르면 발주 품목 표 — [전체 선택]이 찍을 품목만 체크하고 작업 줄이 「품목 N건 라벨 N장 발행」으로 켜진다 — 같은 단추가 [선택 해제]로 바뀐다', async () => {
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
    /* [전체 선택] · [선택 해제]는 단추 하나 — 체크한 줄이 있으면 [선택 해제](사용자 2026-12-01). */
    expect(screen.queryByRole('button', { name: tpo.selectAll })).toBeNull();

    await user.click(first);
    expect(screen.getByRole('button', { name: t.bar.issueLines(1, 2) })).toBeEnabled();
    expect(screen.queryByRole('button', { name: tpo.selectAll })).toBeNull();

    await user.click(screen.getByRole('button', { name: t.bar.clear }));
    expect(screen.getByRole('button', { name: t.bar.issueIdle })).toBeDisabled();
    expect(screen.getByRole('button', { name: tpo.selectAll })).toBeEnabled();
    expect(screen.queryByRole('button', { name: t.bar.clear })).toBeNull();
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
    await user.click(within(linesPane()).getByRole('button', { name: tpo.selectAll }));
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

  it('줄을 누르면 오른쪽 칸에 그 줄의 LOT 탭이 열리고 발주 품목 표는 남는다 — 연 줄을 다시 누르면 닫힌다', async () => {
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
    const { sent } = renderLabelScreen({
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
    /* 단위가 다른 줄은 서버가 자동으로 만들지 못한다 — 줄로 거르지 않고 [자재 관리 LOT 생성]을 둔다. */
    expect(await screen.findByRole('button', { name: t.work.create })).toBeInTheDocument();
    const otherAsked = sentTo(sent, '/logistics/material-lots').filter(
      (each) => each.search.get('itemId') === '8603',
    );
    expect(otherAsked).not.toHaveLength(0);
    expect(otherAsked.every((each) => !each.search.has('purchaseOrderLineId'))).toBe(true);

    /* [전체 선택]은 찍을 수 있는 줄만 — 3장. */
    await user.click(within(linesPane()).getByRole('button', { name: tpo.selectAll }));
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

/**
 * [P/O] 탭에서 줄을 열면 그 줄의 LOT 만 본다(사용자 지시 2026-12-01). 줄의 미출력 수 · LOT 표 · [일괄 출력]이 같은
 * 범위를 세고, [자재 관리 LOT 생성]은 두지 않는다 — 수동 LOT 은 P/O 남은 양 계산 밖이고 줄로 거른 표에 보이지 않는다.
 * 자동으로 만들 수 없는 줄(기본값 없음 · 단위 다름)은 지금처럼 공급사 · 품목 전체와 단추를 둔다.
 */
describe('[P/O] 탭에서 연 줄의 LOT 만 본다', () => {
  const openLineOf = async (
    user: ReturnType<typeof userEvent.setup>,
    itemCode: string,
    unprinted: number,
  ): Promise<HTMLElement> => {
    const row = (await lineBox(itemCode, unprinted)).closest('tr') as HTMLElement;
    await user.click(row.querySelector('td:nth-child(3)') as HTMLElement);

    return row;
  };

  const unprintedLots = async (count: number): Promise<HTMLElement> => {
    const lots = await screen.findByRole('group', { name: tp.tabs.UNPRINTED });
    await waitFor(() => expect(within(lots).getAllByRole('checkbox')).toHaveLength(count));

    return lots;
  };

  it('조회에 그 P/O 라인을 넘긴다 — 같은 품목의 수동 LOT 은 섞이지 않고, 탭의 수는 줄의 미출력과 같다', async () => {
    const user = userEvent.setup();
    const { sent } = renderLabelScreen(withPos());

    await openPo(user);
    await openLineOf(user, 'SYN-ITEM-01', 3);

    /* 품목 가에는 수동으로 만든 미출력 LOT 이 둘 더 있다(9001 · 9002, 번호 날짜 261111) — 이 줄 몫이 아니다. */
    const lots = await unprintedLots(3);
    expect(within(lots).getAllByText(tp.mode.AUTO)).toHaveLength(3);
    expect(within(lots).queryByText(tp.mode.MANUAL)).toBeNull();
    expect(lots).not.toHaveTextContent('|261111|');
    const tabs = screen.getByRole('tablist', { name: tp.tabsLabel });
    expect(within(tabs).getByRole('tab', { name: `${tp.tabs.UNPRINTED}3` })).toBeInTheDocument();

    const asked = sentTo(sent, '/logistics/material-lots');
    expect(asked).not.toHaveLength(0);
    expect(asked.every((each) => each.search.get('purchaseOrderLineId') === '7101')).toBe(true);

    /* 다른 탭도 그 줄만 받고, 미출력 탭을 떠나도 탭의 수는 그 줄의 미출력이다. */
    await user.click(within(tabs).getByRole('tab', { name: tp.tabs.PRINTED }));
    await waitFor(() =>
      expect(sentTo(sent, '/logistics/material-lots').at(-1)?.search.get('tab')).toBe('PRINTED'),
    );
    expect(sentTo(sent, '/logistics/material-lots').at(-1)?.search.get('purchaseOrderLineId')).toBe(
      '7101',
    );
    expect(within(tabs).getByRole('tab', { name: `${tp.tabs.UNPRINTED}3` })).toBeInTheDocument();
  });

  it('기본값이 없는 줄도 그 줄의 LOT 만 본다 — 남은 양 전체가 LOT 하나로 오고 나누라는 안내가 보인다(서버 #1204)', async () => {
    const user = userEvent.setup();
    const base = withPos();
    const { sent } = renderLabelScreen({
      ...base,
      shares: {
        ...base.shares,
        '8201:8603': { creatable: 1, lotQty: 100, package: null, status: 'NO_DEFAULT' },
      },
      purchaseOrders: base.purchaseOrders?.map((po) => ({
        ...po,
        lines: po.lines.map((line) =>
          line.purchaseOrderLineId === 7102 ? { ...line, creatable: 1 } : line,
        ),
      })),
    });

    await openPo(user);
    await openLineOf(user, 'SYN-ITEM-01', 3);
    await unprintedLots(3);
    expect(screen.queryByRole('button', { name: t.work.create })).toBeNull();

    const lines = screen.getByRole('group', { name: tpo.linesTitle('SYN-PO-07') });
    const noDefault = within(lines).getByText('SYN-ITEM-03').closest('tr') as HTMLElement;
    await user.click(noDefault.querySelector('td:nth-child(3)') as HTMLElement);
    await screen.findByRole('heading', { name: /SYN-ITEM-03/u });

    expect(await screen.findByText(tp.notes.wholeLot.NO_DEFAULT)).toBeInTheDocument();
    expect(screen.getByText(tp.notes.divideHint)).toBeInTheDocument();
    await unprintedLots(1);
    expect(screen.queryByRole('button', { name: t.work.create })).toBeNull();
    const asked = sentTo(sent, '/logistics/material-lots').filter(
      (each) => each.search.get('itemId') === '8603',
    );
    expect(asked).not.toHaveLength(0);
    expect(asked.every((each) => each.search.get('purchaseOrderLineId') === '7102')).toBe(true);
  });

  it('연 줄에 찍을 LOT 이 없으면 「미출력 자재 관리 LOT 이 없습니다」만 보인다 — 입하 예정 안내 · 수동 생성 안내는 없다', async () => {
    const user = userEvent.setup();
    renderLabelScreen(withPos());

    /* SYN-PO-08 의 줄은 만들 몫도 미출력도 없다 — 서버는 이때 NO_OPEN_PO 로 답한다. */
    await openPo(user, 'SYN-PO-08');
    const lines = screen.getByRole('group', { name: tpo.linesTitle('SYN-PO-08') });
    const done = (await within(lines).findByText('SYN-ITEM-01')).closest('tr') as HTMLElement;
    await user.click(done.querySelector('td:nth-child(3)') as HTMLElement);

    expect(await screen.findByText(tp.empty.UNPRINTED)).toBeInTheDocument();
    expect(screen.queryByText(tp.notes.NO_OPEN_PO)).toBeNull();
    expect(screen.queryByText(tp.notes.manualHint)).toBeNull();
    expect(screen.queryByRole('button', { name: t.work.create })).toBeNull();
  });

  it('[일괄 출력]도 연 줄의 장수만 센다 — 최대는 그 줄의 미출력이고, 모을 때 그 P/O 라인으로 받는다', async () => {
    const user = userEvent.setup();
    const { sent } = renderLabelScreen(withPos());

    await openPo(user);
    await openLineOf(user, 'SYN-ITEM-01', 3);
    await unprintedLots(3);

    await user.click(screen.getByRole('button', { name: tp.bulk.action }));
    const dialog = await screen.findByRole('dialog', { name: tp.bulk.title });
    const field = within(dialog).getByRole('textbox', { name: tp.bulk.count });

    /* 품목 가의 미출력은 수동 2장을 더해 5장이지만 이 줄은 3장이다 — 4장은 넘는다. */
    await user.clear(field);
    await user.type(field, '4');
    expect(within(dialog).getByText(tp.bulk.over(3))).toBeInTheDocument();
    expect(within(dialog).getByText(tp.bulk.overBodyLine(4))).toBeInTheDocument();

    await user.clear(field);
    await user.type(field, '2');
    const before = sentTo(sent, '/logistics/material-lots').length;
    await user.click(within(dialog).getByRole('button', { name: tp.bulk.submit(2) }));

    expect(await screen.findByRole('button', { name: t.preview.print(2) })).toBeInTheDocument();
    const collected = sentTo(sent, '/logistics/material-lots').slice(before);
    expect(collected).not.toHaveLength(0);
    expect(collected.every((each) => each.search.get('purchaseOrderLineId') === '7101')).toBe(true);
  });

  it('번호 스캔 — 찾은 LOT 이 고른 P/O 의 줄 몫이면 그 줄을 열고, 수동 LOT 이면 줄을 열지 않고 품목 전체를 보인다', async () => {
    const user = userEvent.setup();
    const { sent } = renderLabelScreen(withPos());

    await openPo(user);
    /* 줄을 한 번 열어 그 줄 몫 LOT 을 만들어 둔다(미출력 조회가 만든다 — 번호는 흉내 서버가 9001 부터 매긴다). */
    const first = await openLineOf(user, 'SYN-ITEM-01', 3);
    await unprintedLots(3);
    await openLineOf(user, 'SYN-ITEM-03', 2);
    await screen.findByRole('heading', { name: /SYN-ITEM-03/u });
    expect(first).not.toHaveAttribute('aria-current');

    const field = screen.getByRole('textbox', { name: tp.scanLabel });
    await user.type(field, 'SYN-ITEM-01|100|261130|SYN-P-01|9002{Enter}');
    await waitFor(() => expect(first).toHaveAttribute('aria-current', 'true'));
    await waitFor(() =>
      expect(
        sentTo(sent, '/logistics/material-lots').at(-1)?.search.get('purchaseOrderLineId'),
      ).toBe('7101'),
    );
    expect(screen.queryByRole('button', { name: t.work.create })).toBeNull();

    /* 수동으로 만든 LOT(9001)은 어느 줄 몫도 아니다 — 줄을 열지 않고 공급사 · 품목 전체로 보인다. */
    await user.clear(field);
    await user.type(field, `${lot(9001).lotNo}{Enter}`);
    await waitFor(() => expect(first).not.toHaveAttribute('aria-current'));
    await waitFor(() =>
      expect(
        sentTo(sent, '/logistics/material-lots').at(-1)?.search.has('purchaseOrderLineId'),
      ).toBe(false),
    );
    expect(await screen.findByRole('button', { name: t.work.create })).toBeInTheDocument();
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

describe('[수정] 창 [나누기] 탭 — 포장 단위로 LOT 나누기(안 C · 서버 #1206)', () => {
  /** SYN-ITEM-03 은 기본값이 없어 P/O 남은 양 100 이 LOT 하나로 온다(서버 #1204). */
  const wholeLot = (over: Partial<HarnessOptions> = {}): HarnessOptions => {
    const base = withPos();

    return {
      ...base,
      shares: {
        ...base.shares,
        '8201:8603': {
          creatable: 1,
          lotQty: 100,
          package: null,
          status: 'NO_DEFAULT',
          po: { purchaseOrderLineId: 7102, purchaseOrderNo: 'SYN-PO-07', lineNo: 2 },
        },
      },
      purchaseOrders: base.purchaseOrders?.map((po) => ({
        ...po,
        lines: po.lines.map((line) =>
          line.purchaseOrderLineId === 7102 ? { ...line, creatable: 1 } : line,
        ),
      })),
      ...over,
    };
  };

  const openDivide = async (user: ReturnType<typeof userEvent.setup>): Promise<HTMLElement> => {
    await openPo(user);
    const row = (await lineBox('SYN-ITEM-03', 1)).closest('tr') as HTMLElement;
    await user.click(row.querySelector('td:nth-child(3)') as HTMLElement);
    const lots = await screen.findByRole('group', { name: tp.tabs.UNPRINTED });
    await waitFor(() => expect(within(lots).getAllByRole('checkbox')).toHaveLength(1));
    await user.click(within(lots).getByRole('button', { name: tp.revise.action }));
    const dialog = await screen.findByRole('dialog', { name: tp.revise.title });
    await user.click(within(dialog).getByRole('tab', { name: tp.revise.modes.divide }));

    return dialog;
  };

  it('안내 줄이 [수정]의 [나누기]를 가리킨다', async () => {
    const user = userEvent.setup();
    renderLabelScreen(wholeLot());

    await openPo(user);
    const row = (await lineBox('SYN-ITEM-03', 1)).closest('tr') as HTMLElement;
    await user.click(row.querySelector('td:nth-child(3)') as HTMLElement);
    expect(await screen.findByText(tp.notes.divideHint)).toBeInTheDocument();
  });

  it('30 을 넣으면 「30 EA × 3개 · 10 EA × 1개」를 보이고, 나누면 그 줄의 미출력이 4장이 된다', async () => {
    const user = userEvent.setup();
    const { sent } = renderLabelScreen(wholeLot());
    const dialog = await openDivide(user);

    expect(within(dialog).getByRole('button', { name: tp.revise.divide.saveIdle })).toBeDisabled();
    await user.type(within(dialog).getByRole('textbox', { name: tp.revise.divide.unit }), '30');
    expect(within(dialog).getByText(tp.revise.divide.pieces('30 EA', 3))).toBeInTheDocument();
    expect(within(dialog).getByText(tp.revise.divide.pieces('10 EA', 1))).toBeInTheDocument();
    expect(within(dialog).getByText(tp.revise.divide.sum(4, '100 EA'))).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: tp.revise.divide.save(4) }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: tp.revise.title })).toBeNull());

    const asked = sent.filter((each) => each.path.endsWith(':divide'));
    expect(asked).toHaveLength(1);
    expect(asked[0]?.body).toEqual({ lotQty: 30 });
    expect(asked[0]?.headers.get('Idempotency-Key')).not.toBeNull();
    expect(asked[0]?.headers.get('X-Worker-No')).not.toBeNull();
    expect(await screen.findByText(tp.revise.divide.saved(4))).toBeInTheDocument();
    const lots = await screen.findByRole('group', { name: tp.tabs.UNPRINTED });
    await waitFor(() => expect(within(lots).getAllByRole('checkbox')).toHaveLength(4));
    /* 나눈 뒤에는 「LOT 하나로 만들었습니다」 안내를 걷는다 — 서버 상태는 그대로 NO_DEFAULT 다. */
    expect(screen.queryByText(tp.notes.wholeLot.NO_DEFAULT)).toBeNull();
    expect(await lineBox('SYN-ITEM-03', 4)).toBeInTheDocument();
  });

  it('LOT 수량 이상이면 막는다 — 까닭을 보이고 단추는 꺼진다', async () => {
    const user = userEvent.setup();
    renderLabelScreen(wholeLot());
    const dialog = await openDivide(user);

    await user.type(within(dialog).getByRole('textbox', { name: tp.revise.divide.unit }), '100');
    expect(within(dialog).getByRole('alert')).toHaveTextContent(
      tp.revise.divide.problems.range('100 EA'),
    );
    expect(within(dialog).getByRole('button', { name: tp.revise.divide.saveIdle })).toBeDisabled();
  });

  it('이미 출력한 LOT 이면(409) 창을 닫고 알린다', async () => {
    const user = userEvent.setup();
    renderLabelScreen(wholeLot({ divideFail: { status: 409, code: 'ALREADY_PRINTED' } }));
    const dialog = await openDivide(user);

    await user.type(within(dialog).getByRole('textbox', { name: tp.revise.divide.unit }), '50');
    await user.click(within(dialog).getByRole('button', { name: tp.revise.divide.save(2) }));
    expect(await screen.findByText(tp.revise.alreadyPrinted)).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: tp.revise.title })).toBeNull();
  });
});
