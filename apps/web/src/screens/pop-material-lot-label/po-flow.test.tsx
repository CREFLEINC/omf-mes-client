import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { rememberPopViewMode } from '../../patterns/pop-view-mode';

import {
  HARNESS_NOW,
  PLANT_ID,
  group,
  lot,
  renderLabelScreen,
  sentTo,
  type HarnessOptions,
} from './screen-harness';
import { calendarWeek } from '../pop-work-history/period';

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
  within(await screen.findByRole('list', { name: tpo.title })).findByRole('button', {
    name: new RegExp(poNo, 'u'),
  });

const lineBox = async (itemCode: string, unprinted: number): Promise<HTMLElement> =>
  screen.findByRole('checkbox', { name: tpo.lineName(itemCode, unprinted) });

const openPo = async (user: ReturnType<typeof userEvent.setup>, poNo = 'SYN-PO-07') => {
  await user.click(await poButton(poNo));
  await screen.findByRole('heading', { name: tpo.linesTitle(poNo) });
};

describe('P/O → 발주 품목 체크 → 출력', () => {
  it('왼쪽은 공급사 · 발주번호 · 납기 · 미출력 목록이다 — 공급사 칸은 따로 없다', async () => {
    const { sent } = renderLabelScreen(withPos());

    const views = await screen.findByRole('tablist', { name: tpo.viewLabel });
    expect(within(views).getByRole('tab', { name: tpo.title })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    const busy = await poButton('SYN-PO-07');
    expect(busy).toHaveTextContent(
      `합성 공급사 가${tp.chipUnprinted(5)}SYN-PO-07${tpo.due('11-28')}`,
    );
    const idle = await poButton('SYN-PO-08');
    expect(idle).toHaveTextContent(`합성 공급사 가${tp.chipUnprinted(0)}SYN-PO-08`);
    expect(idle).toHaveClass('mll-idle');

    const asked = sentTo(sent, '/logistics/material-lot-purchase-orders')[0];
    expect(asked?.search.get('plantId')).toBe(String(PLANT_ID));
    expect(asked?.search.has('supplierId')).toBe(false);
    expect(screen.queryByRole('list', { name: tc.suppliers })).toBeNull();
    expect(sentTo(sent, '/logistics/material-lot-suppliers')).toHaveLength(0);
    expect(sentTo(sent, '/logistics/material-lot-pairs')).toHaveLength(0);
    expect(sentTo(sent, '/logistics/material-lots')).toHaveLength(0);
    expect(screen.getByText(tpo.pickPo)).toBeInTheDocument();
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
    expect(screen.queryByRole('tablist', { name: tpo.viewLabel })).toBeNull();
  });
});

describe('[P/O] 탭에서 연 줄의 LOT 만 본다', () => {
  const openLineOf = async (
    user: ReturnType<typeof userEvent.setup>,
    itemCode: string,
    unprinted: number,
  ): Promise<HTMLElement> => {
    const row = (await lineBox(itemCode, unprinted)).closest('tr') as HTMLElement;
    await user.click(row.querySelector('td:nth-child(2)') as HTMLElement);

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

    const lots = await unprintedLots(3);
    expect(lots).not.toHaveTextContent('|261111|');
    const tabs = screen.getByRole('tablist', { name: tp.tabsLabel });
    expect(within(tabs).getByRole('tab', { name: `${tp.tabs.UNPRINTED}3` })).toBeInTheDocument();

    const asked = sentTo(sent, '/logistics/material-lots');
    expect(asked).not.toHaveLength(0);
    expect(asked.every((each) => each.search.get('purchaseOrderLineId') === '7101')).toBe(true);

    await user.click(within(tabs).getByRole('tab', { name: tp.tabs.PRINTED }));
    await waitFor(() =>
      expect(sentTo(sent, '/logistics/material-lots').at(-1)?.search.get('tab')).toBe('PRINTED'),
    );
    expect(sentTo(sent, '/logistics/material-lots').at(-1)?.search.get('purchaseOrderLineId')).toBe(
      '7101',
    );
    expect(within(tabs).getByRole('tab', { name: `${tp.tabs.UNPRINTED}3` })).toBeInTheDocument();
  });

  it('번호 스캔 — 찾은 LOT 이 고른 P/O 의 줄 몫이면 그 줄을 열고, 수동 LOT 이면 줄을 열지 않고 품목 전체를 보인다', async () => {
    const user = userEvent.setup();
    const { sent } = renderLabelScreen(withPos());

    await openPo(user);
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
});

describe('[수정] 창 [나누기] 탭 — 포장 단위로 LOT 나누기(안 C · 서버 #1206)', () => {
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
    await user.click(row.querySelector('td:nth-child(2)') as HTMLElement);
    const lots = await screen.findByRole('group', { name: tp.tabs.UNPRINTED });
    await waitFor(() => expect(within(lots).getAllByRole('checkbox')).toHaveLength(1));
    await user.click(within(lots).getByRole('button', { name: tp.revise.action }));
    const dialog = await screen.findByRole('dialog', { name: tp.revise.title });
    await user.click(within(dialog).getByRole('tab', { name: tp.revise.modes.divide }));

    return dialog;
  };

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
    expect(screen.queryByText(tp.notes.wholeLot.NO_DEFAULT)).toBeNull();
    expect(await lineBox('SYN-ITEM-03', 4)).toBeInTheDocument();
  });
});

describe('PC 모드', () => {
  beforeEach(() => {
    rememberPopViewMode('pc');
  });

  it('발주 품목을 선택하면 그 라인의 미출력 LOT 을 모두 발행하고, 선택 전에는 보내지 않는다', async () => {
    const user = userEvent.setup();
    const { sent } = renderLabelScreen(withPos());
    const issues = () => sentTo(sent, '/app/document-issues').filter((each) => each.body !== null);

    await user.click(await screen.findByText('SYN-PO-07'));
    const box = await screen.findByRole('checkbox', { name: t.pc.selectLine('SYN-ITEM-01') });
    await user.keyboard('{F9}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(sentTo(sent, '/logistics/material-lots')).toHaveLength(0);

    await user.click(box);
    await user.keyboard('{F9}');
    await user.click(await screen.findByRole('button', { name: t.preview.print(3) }));
    await waitFor(() => {
      expect(issues()).toHaveLength(3);
    });
    expect(
      sentTo(sent, '/logistics/material-lots').every(
        (each) => each.search.get('purchaseOrderLineId') === '7101',
      ),
    ).toBe(true);
  });

  it('줄을 누르면 그 라인의 LOT 을 조회하고, 하나를 선택해야 수량 수정이 열린다', async () => {
    const user = userEvent.setup();
    const { sent } = renderLabelScreen(withPos());

    await user.click(await screen.findByText('SYN-PO-07'));
    await user.click(await screen.findByText('SYN-ITEM-01'));
    const lots = await screen.findByRole('table', { name: t.pc.lots });
    await waitFor(() => expect(within(lots).getAllByRole('checkbox')).toHaveLength(4));
    expect(sentTo(sent, '/logistics/material-lots').at(-1)?.search.get('purchaseOrderLineId')).toBe(
      '7101',
    );

    const revise = screen.getByRole('button', { name: t.pc.revise });
    expect(revise).toBeDisabled();
    await user.click(within(lots).getAllByRole('checkbox')[1] as HTMLElement);
    expect(revise).toBeEnabled();
    await user.click(within(lots).getAllByRole('checkbox')[2] as HTMLElement);
    expect(revise).toBeDisabled();
  });

  it('납기 기간을 서버에 보내고 첫 쪽 100건만 받는다', async () => {
    const user = userEvent.setup();
    const words = messages.popWorkHistory.period;
    const { from, to } = calendarWeek();
    const { sent } = renderLabelScreen(withPos());

    await screen.findByText('SYN-PO-07');
    const [field] = screen.getAllByRole('group', { name: words.by.due });
    await user.click(within(field as HTMLElement).getByRole('button', { name: words.units.week }));
    await waitFor(() => {
      expect(
        sentTo(sent, '/logistics/material-lot-purchase-orders').map((each) => [
          each.search.get('page'),
          each.search.get('size'),
          each.search.get('expectedReceiptDateFrom'),
          each.search.get('expectedReceiptDateTo'),
        ]),
      ).toEqual([
        ['1', '100', null, null],
        ['1', '100', from, to],
      ]);
    });
  });

  it('출력 완료 LOT 은 100건씩 받아 쪽을 넘겨도 선택을 유지하고, 미출력 LOT 은 한 번에 15건만 만든다', async () => {
    const user = userEvent.setup();
    const nav = messages.screenPatterns.pageNav;
    const printed = Array.from({ length: 101 }, (_each, index) =>
      lot(9001 + index, {
        lastLabelIssue: {
          issueSeq: 1,
          issuedAt: '2026-11-11T01:12:00Z',
          printOutcome: 'SUCCEEDED',
        },
      }),
    );
    const { sent } = renderLabelScreen({ groups: [group(printed)], purchaseOrders: undefined });
    const lotCalls = () =>
      sentTo(sent, '/logistics/material-lots').map((each) => [
        each.search.get('tab'),
        each.search.get('page'),
        each.search.get('size'),
      ]);
    const lotSection = () =>
      within(screen.getByRole('table', { name: t.pc.lots }).closest('section') as HTMLElement);

    await user.click(await screen.findByText('합성 공급사 가'));
    await user.click(await screen.findByText('SYN-ITEM-01'));
    await waitFor(() => {
      expect(lotCalls()).toEqual([['UNPRINTED', '1', '15']]);
    });
    expect(lotSection().queryByRole('navigation', { name: nav.label })).toBeNull();

    await user.click(lotSection().getByText(t.pc.tabs.PRINTED));
    await waitFor(() => expect(lotSection().getAllByRole('checkbox')).toHaveLength(101));
    await user.click(lotSection().getByRole('checkbox', { name: t.pc.selectAll }));
    await user.click(lotSection().getByRole('button', { name: nav.next }));
    await waitFor(() => expect(lotSection().getAllByRole('checkbox')).toHaveLength(2));
    expect(lotCalls().slice(1)).toEqual([
      ['PRINTED', '1', '100'],
      ['PRINTED', '2', '100'],
    ]);
    expect(screen.getByText(t.pc.picked(100))).toBeInTheDocument();
  });

  const openLines = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
    await user.click(await screen.findByText('SYN-PO-07'));
    await screen.findByRole('checkbox', { name: t.pc.selectLine('SYN-ITEM-01') });
  };
  const qtyBox = (itemCode: string): HTMLElement =>
    screen.getByRole('textbox', { name: t.pc.issueQtyOf(itemCode) });

  it('이번 수량만큼만 발행하고, LOT 수량으로 나누어떨어지지 않으면 마지막 LOT 을 남는 수량으로 고친다', async () => {
    const user = userEvent.setup();
    const { sent } = renderLabelScreen(withPos());
    const issues = () => sentTo(sent, '/app/document-issues').filter((each) => each.body !== null);

    await openLines(user);
    await user.type(qtyBox('SYN-ITEM-01'), '150');
    expect(screen.getByRole('checkbox', { name: t.pc.selectLine('SYN-ITEM-01') })).toBeChecked();
    expect(screen.getByText(t.bar.lead.lines(1, 2))).toBeInTheDocument();

    await user.keyboard('{F9}');
    await user.click(await screen.findByRole('button', { name: t.preview.print(2) }));
    await waitFor(() => {
      expect(issues()).toHaveLength(2);
    });

    const revised = sent.filter((each) => each.path.endsWith(':revise'));
    expect(revised).toHaveLength(1);
    expect(revised[0]?.body).toEqual({
      qty: 50,
      package: { uomId: ROLL.uomId, count: 5, qtyPerPackage: 10 },
    });
    await waitFor(() => {
      expect(qtyBox('SYN-ITEM-01')).toHaveValue('');
    });
  });

  it('미출력 수량보다 많으면 발행하지 않고, 수량을 지우면 선택도 풀린다', async () => {
    const user = userEvent.setup();
    const { sent } = renderLabelScreen(withPos());

    await openLines(user);
    const table = screen.getByRole('table', { name: t.pc.lines });
    const headers = within(table).getAllByRole('columnheader');
    const at = headers.findIndex((header) => header.textContent === t.pc.unprintedQty);
    const row = within(table).getByRole('row', { name: /SYN-ITEM-01/u });
    expect(within(row).getAllByRole('cell')[at]).toHaveTextContent('300');
    expect(within(row).getAllByRole('cell')[at + 1]).toHaveTextContent('3');
    await user.type(qtyBox('SYN-ITEM-01'), '301');
    expect(qtyBox('SYN-ITEM-01')).toBeInvalid();
    expect(screen.getByRole('alert')).toHaveTextContent(t.pc.issueQtyOver('SYN-ITEM-01', '300 EA'));
    await user.keyboard('{F9}');
    expect(sentTo(sent, '/logistics/material-lots')).toHaveLength(0);

    await user.clear(qtyBox('SYN-ITEM-01'));
    expect(
      screen.getByRole('checkbox', { name: t.pc.selectLine('SYN-ITEM-01') }),
    ).not.toBeChecked();
    await user.type(qtyBox('SYN-ITEM-01'), '0');
    await user.keyboard('{F9}');
    expect(sentTo(sent, '/logistics/material-lots')).toHaveLength(0);
  });

  it('품목을 검색하면 보이는 품목만 전체 선택하고, 다른 발주를 보고 와도 입력한 수량이 남는다', async () => {
    const user = userEvent.setup();
    renderLabelScreen(withPos());

    await openLines(user);
    const search = screen.getByRole('textbox', { name: t.pc.itemSearch });
    await user.type(search, 'item-03');
    expect(screen.queryByText('SYN-ITEM-01')).toBeNull();
    expect(screen.getByText(t.pc.lineCount(1, 2))).toBeInTheDocument();
    const table = screen.getByRole('table', { name: t.pc.lines });
    await user.click(within(table).getByRole('checkbox', { name: t.pc.selectAll }));
    expect(screen.getByText(t.bar.lead.lines(1, 2))).toBeInTheDocument();

    await user.type(search, '{Enter}50{Enter}');
    expect(search).toHaveFocus();
    expect(screen.getByText(t.bar.lead.lines(1, 1))).toBeInTheDocument();

    await user.click(screen.getByText('SYN-PO-08'));
    await waitFor(() => {
      expect(screen.queryByText('SYN-ITEM-03')).toBeNull();
    });
    await user.click(screen.getByText('SYN-PO-07'));
    expect(
      await screen.findByRole('textbox', { name: t.pc.issueQtyOf('SYN-ITEM-03') }),
    ).toHaveValue('50');
  });

  it('생산에 부족한 품목이 있으면 맨 위에 두고 부족한 양과 필요일을 보인다', async () => {
    const user = userEvent.setup();
    const options = withPos();
    const lines = options.purchaseOrders?.[0]?.lines ?? [];
    Object.assign(lines[1] ?? {}, { shortageQty: 1200, shortageDate: '2026-12-26' });
    renderLabelScreen(options);

    await openLines(user);
    const table = screen.getByRole('table', { name: t.pc.lines });
    const [header, first, second] = within(table).getAllByRole('row');
    const at = within(header as HTMLElement)
      .getAllByRole('columnheader')
      .findIndex((cell) => cell.textContent === messages.common.shortage.label);
    const cellsOf = (row: HTMLElement | undefined) =>
      within(row as HTMLElement)
        .getAllByRole('cell')
        .slice(at, at + 2)
        .map((cell) => cell.textContent);
    expect(at).toBeGreaterThan(0);
    expect(first).toHaveTextContent('SYN-ITEM-03');
    expect(cellsOf(first)).toEqual(['1,200', '12-26']);
    expect(second).toHaveTextContent('SYN-ITEM-01');
    expect(cellsOf(second)).toEqual(['', '']);

    await user.click(screen.getByText('SYN-PO-08'));
    await waitFor(() => {
      expect(
        screen.queryByRole('columnheader', { name: messages.common.shortage.label }),
      ).toBeNull();
    });
  });
});
