import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { jsonResponse } from '../../test/api-harness';
import { rememberPopViewMode } from '../../patterns/pop-view-mode';
import {
  lookupOf,
  pressKeys,
  receivedOf,
  renderReturn,
  splitLotOf,
  woLotOf,
  workOrderOf,
} from './test-kit';
import { calendarWeek } from '../pop-work-history/period';

const t = messages.materialReturn;
const B_S1 = 'SYN-M00000220261127000041';

beforeEach(() => {
  globalThis.localStorage.clear();
  rememberPopViewMode('pop');
});

afterEach(() => {
  delete window.pop;
  globalThis.localStorage.clear();
});

const shellPrints = () => {
  const saved: string[] & { texts?: string[] } = [];
  saved.texts = [];
  window.pop = {
    rendition: {
      save: (bytes: Uint8Array, label: string) => {
        saved.push(label);
        saved.texts?.push(new TextDecoder().decode(bytes));
        return Promise.resolve('/tmp/x.tspl');
      },
    },
  } as unknown as typeof window.pop;
  return saved;
};

const openFind = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole('button', { name: t.pop.byWorkOrder }));
  return screen.findByRole('dialog', { name: t.findByWo.title });
};

const WORK_ORDERS = [
  workOrderOf(),
  workOrderOf({
    workOrderId: 620,
    workOrderNo: 'WO-SYN-0008',
    unprintedLotCount: 0,
    lastIssuedAt: '2026-11-27T00:55:00Z',
  }),
  workOrderOf({
    workOrderId: 601,
    workOrderNo: 'WO-SYN-0002',
    unprintedLotCount: 0,
    finalized: true,
    lastIssuedAt: '2026-11-25T01:10:00Z',
    returnableMaterial: {
      item: { itemId: 23, itemCode: 'SYN-A100', itemName: '합성 볼트 M4×10' },
      otherItemCount: 0,
    },
  }),
];

const LOTS = [
  woLotOf(),
  woLotOf({
    lotId: 539,
    lotNo: 'SYN-M00000220261127000039',
    item: { itemId: 22, itemCode: 'SYN-D015', itemName: '합성 나사 와셔' },
    labelUnprinted: false,
    issueQty: 200,
    returnableQty: 150,
  }),
];

describe('P-01-03 W/O 로 찾기', () => {
  it('US4-1 반납이 남은 W/O 가 최근 순으로 「라벨 미발행 n」·「최종 마감」과 함께 보이고, 번호 일부로 찾는다', async () => {
    const user = userEvent.setup();
    const { sent } = renderReturn({
      workOrders: (query) =>
        query === null ? WORK_ORDERS : WORK_ORDERS.filter((wo) => wo.workOrderNo.includes(query)),
    });

    const dialog = await openFind(user);
    const list = await within(dialog).findByRole('list', { name: t.findByWo.recent });
    const items = within(list).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual([
      expect.stringContaining('WO-SYN-0011'),
      expect.stringContaining('WO-SYN-0008'),
      expect.stringContaining('WO-SYN-0002'),
    ]);
    expect(within(items[0] as HTMLElement).getByText(t.findByWo.unprinted(1))).toBeTruthy();
    expect(within(items[2] as HTMLElement).getByText(t.findByWo.finalized)).toBeTruthy();
    expect(items[0]?.textContent).toContain('SYN-B220 합성 하우징 커버 외 2 · 공정 20 조립 · L2');
    expect(items[0]?.textContent).not.toContain('SYN-P900');
    expect(items[2]?.textContent).toContain('SYN-A100 합성 볼트 M4×10 · 공정 20 조립 · L2');
    expect(items[2]?.textContent).not.toContain('외');

    await user.click(within(dialog).getByRole('searchbox', { name: t.findByWo.search }));
    const search = await screen.findByRole('dialog', {
      name: messages.popUniform.scan.manualTitle(t.findByWo.search),
    });
    await user.type(within(search).getByRole('textbox'), '0011');
    await user.click(within(search).getByRole('button', { name: messages.popUniform.scan.search }));

    await waitFor(() => {
      expect(
        within(within(dialog).getByRole('list', { name: t.findByWo.recent })).getAllByRole(
          'listitem',
        ),
      ).toHaveLength(1);
    });
    expect(
      sent.some(
        (each) =>
          each.path === '/production/material-returns/work-orders' &&
          each.search.get('q') === '0011',
      ),
    ).toBe(true);
  });

  it('US4-4 · US4-5 LOT · 수량을 담으면 「W/O 로 찾음」 줄이 되고, 보내면 고른 W/O 가 실리며 미발행이면 라벨 찍기가 이어 뜬다', async () => {
    const user = userEvent.setup();
    const saved = shellPrints();
    const { sent } = renderReturn({
      workOrders: () => WORK_ORDERS,
      workOrderLots: () => LOTS,
      lookup: (lotNo) =>
        jsonResponse(
          lookupOf({
            lotId: 541,
            lotNo,
            item: { itemId: 21, itemCode: 'SYN-B220', itemName: '합성 하우징 커버' },
            returnableQty: 300,
            workOrder: { workOrderId: 635, workOrderNo: 'WO-SYN-0011', finalized: false },
            labelUnprinted: true,
          }),
        ),
      receive: (body) => jsonResponse(receivedOf(body, [541]), { status: 201 }),
      splitLots: [splitLotOf(541, B_S1)],
    });

    const dialog = await openFind(user);
    await user.click(await within(dialog).findByText('WO-SYN-0011'));
    await within(dialog).findByRole('group', { name: t.findByWo.lotTable.label });
    await pressKeys(user, '40');
    await user.click(within(dialog).getByRole('button', { name: t.findByWo.add }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: t.findByWo.title })).toBeNull();
    });
    const table = screen.getByRole('group', { name: t.pop.table.label });
    expect(within(table).getByText(t.pop.byWorkOrderChip)).toBeTruthy();
    expect(within(table).queryByText('WO-SYN-0011')).toBeNull();
    expect(sent.find((each) => each.path.endsWith('/lot-lookup'))?.search.get('lotNo')).toBe(B_S1);

    await user.click(screen.getByRole('button', { name: t.pop.submit(1) }));
    const label = await screen.findByRole('dialog', { name: t.label.title(1) });
    const post = sent.find(
      (each) => each.method === 'POST' && each.path === '/production/material-returns',
    );
    expect((post?.body as { lines: unknown[] }).lines).toEqual([
      { lotId: 541, returnQty: 40, workOrderId: 635 },
    ]);

    await within(label).findByText(B_S1);
    expect(within(label).getByText('40 EA')).toBeTruthy();
    expect(within(label).queryByText('300 EA')).toBeNull();
    expect(
      sent
        .filter((each) => each.path === '/logistics/split-material-lots')
        .map((each) => [each.search.get('lotIds'), each.search.get('labelState')]),
    ).toEqual([['541', 'UNPRINTED']]);
    await user.click(within(label).getByRole('button', { name: t.label.print }));
    await screen.findByText(t.label.printed(1));

    const issue = sent.find(
      (each) => each.method === 'POST' && each.path === '/app/document-issues',
    );
    expect(issue?.body).toMatchObject({
      documentTypeCode: 'MATERIAL_LOT_LABEL',
      targets: [{ targetTypeCode: 'LOT', targetId: 541 }],
    });
    expect(saved).toHaveLength(1);
    expect(saved.texts?.[0]).toContain('"40 EA"');
    expect(saved.texts?.[0]).not.toContain('"300 EA"');
  });

  it('US4-5 라벨 찍기 창의 [나중에]는 찍지 않고 닫는다(분할 LOT 라벨 탭에 남는다)', async () => {
    const user = userEvent.setup();
    const { sent } = renderReturn({
      lookup: (lotNo) => jsonResponse(lookupOf({ lotId: 541, lotNo, labelUnprinted: true })),
      receive: (body) => jsonResponse(receivedOf(body, [541]), { status: 201 }),
      splitLots: [splitLotOf(541, B_S1)],
    });

    await user.type(screen.getByRole('textbox', { name: t.pop.scanLabel }), `${B_S1}{Enter}`);
    await screen.findByText(B_S1);
    await pressKeys(user, '7');
    await user.click(screen.getByRole('button', { name: t.pop.submit(1) }));
    const label = await screen.findByRole('dialog', { name: t.label.title(1) });
    await user.click(within(label).getByRole('button', { name: t.label.later }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: t.label.title(1) })).toBeNull();
    });
    expect(sent.some((each) => each.path === '/app/document-issues')).toBe(false);
  });
});

describe('W/O 로 찾기 — 생산 POP 반납 수량(#2772)', () => {
  it('LOT 을 고르면 그 W/O 의 입고 안 된 반납 수량을 채운다', async () => {
    const user = userEvent.setup();
    renderReturn({
      workOrders: () => WORK_ORDERS,
      workOrderLots: () => [woLotOf({ suggestedQty: 300, fieldReturnPendingQty: 120 })],
    });

    const dialog = await openFind(user);
    await user.click(await within(dialog).findByText('WO-SYN-0011'));
    await within(dialog).findByRole('group', { name: t.findByWo.lotTable.label });

    expect(
      (within(dialog).getByRole('textbox', { name: t.findByWo.qty }) as HTMLInputElement).value,
    ).toBe('120');
  });

  it('담은 줄은 그 W/O 의 반납 수량을 라벨 수량으로 본다(LOT 전체 합이 아니다)', async () => {
    const user = userEvent.setup();
    const { sent } = renderReturn({
      workOrders: () => WORK_ORDERS,
      workOrderLots: () => [woLotOf({ fieldReturnPendingQty: 120 })],
      lookup: (lotNo) =>
        jsonResponse(
          lookupOf({ lotId: 541, lotNo, returnableQty: 300, fieldReturnPendingQty: 200 }),
        ),
    });

    const dialog = await openFind(user);
    await user.click(await within(dialog).findByText('WO-SYN-0011'));
    await within(dialog).findByRole('group', { name: t.findByWo.lotTable.label });
    await user.click(within(dialog).getByRole('button', { name: t.findByWo.add }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: t.findByWo.title })).toBeNull();
    });
    await user.click(screen.getByRole('button', { name: t.pop.submit(1) }));

    await waitFor(() => {
      expect(screen.queryByRole('group', { name: t.pop.table.label })).toBeNull();
    });
    expect(sent.filter((each) => each.method === 'POST')).toHaveLength(1);
    expect(screen.queryByRole('dialog', { name: t.relabel.title })).toBeNull();
  });
});

describe('P-01-03 반납 입고 PC 모드', () => {
  beforeEach(() => {
    rememberPopViewMode('pc');
  });

  afterEach(() => {
    globalThis.localStorage.clear();
  });

  it('작업지시의 LOT 여러 개를 한 번에 추가하고 표에서 수량을 고쳐 F9 로 보낸다', async () => {
    const user = userEvent.setup();
    const { sent } = renderReturn({
      workOrders: () => WORK_ORDERS,
      workOrderLots: () => LOTS,
      lookup: (lotNo) => {
        const lot = LOTS.find((each) => each.lotNo === lotNo);

        return jsonResponse(
          lookupOf({ lotId: lot?.lotId, lotNo, returnableQty: lot?.returnableQty }),
        );
      },
    });

    await user.click(await screen.findByText('WO-SYN-0011'));
    for (const lot of LOTS) {
      await user.click(await screen.findByRole('checkbox', { name: t.pc.selectLot(lot.lotNo) }));
    }
    await user.click(screen.getByRole('button', { name: t.pc.addPicked }));

    const qty = await screen.findByRole('textbox', {
      name: t.pc.qtyOf('SYN-M00000220261127000039'),
    });
    await user.clear(qty);
    await user.type(qty, '999');
    await user.keyboard('{F9}');
    expect(sent.filter((each) => each.method === 'POST')).toHaveLength(0);

    await user.clear(qty);
    await user.type(qty, '40');
    await user.keyboard('{F9}');
    await waitFor(() => {
      expect(sent.filter((each) => each.method === 'POST')).toHaveLength(1);
    });
    const body = sent.find((each) => each.method === 'POST')?.body as {
      lines: { lotId: number; returnQty: number }[];
    };
    expect(body.lines.map((line) => line.lotId).sort()).toEqual(
      LOTS.map((lot) => lot.lotId).sort(),
    );
    expect(body.lines.find((line) => line.lotId === 539)?.returnQty).toBe(40);
  });

  it('작업지시는 100건씩 받고, 쪽을 넘기면 고른 작업지시를 푼다', async () => {
    const user = userEvent.setup();
    const { sent } = renderReturn({
      workOrders: () => WORK_ORDERS,
      workOrderTotal: 150,
      workOrderLots: () => LOTS,
    });
    const listCalls = () =>
      sent
        .filter((each) => each.path === '/production/material-returns/work-orders')
        .map((each) => [each.search.get('page'), each.search.get('size')]);

    await user.click(await screen.findByText('WO-SYN-0011'));
    await screen.findByRole('checkbox', { name: t.pc.selectLot(LOTS[0]?.lotNo ?? '') });
    await user.click(screen.getByRole('button', { name: messages.screenPatterns.pageNav.next }));
    await waitFor(() => {
      expect(listCalls()).toEqual([
        ['1', '100'],
        ['2', '100'],
      ]);
    });
    expect(
      screen.queryByRole('checkbox', { name: t.pc.selectLot(LOTS[0]?.lotNo ?? '') }),
    ).toBeNull();
  });

  it('최근 출고 기간을 서버에 보내고 보고 있는 쪽만 받는다', async () => {
    const user = userEvent.setup();
    const words = messages.popWorkHistory.period;
    const { from, to } = calendarWeek();
    const { sent } = renderReturn({ workOrders: () => WORK_ORDERS, workOrderTotal: 150 });
    const listCalls = () =>
      sent
        .filter((each) => each.path === '/production/material-returns/work-orders')
        .map((each) => [
          each.search.get('page'),
          each.search.get('size'),
          each.search.get('lastIssuedDateFrom'),
          each.search.get('lastIssuedDateTo'),
        ]);

    await screen.findByText('WO-SYN-0011');
    const [field] = screen.getAllByRole('group', { name: words.by.lastShipped });
    await user.click(within(field as HTMLElement).getByRole('button', { name: words.units.week }));
    await waitFor(() => {
      expect(listCalls()).toHaveLength(2);
    });
    await user.click(
      await screen.findByRole('button', { name: messages.screenPatterns.pageNav.next }),
    );
    await waitFor(() => {
      expect(listCalls()).toEqual([
        ['1', '100', null, null],
        ['1', '100', from, to],
        ['2', '100', from, to],
      ]);
    });
  });
  it('#2772 작업지시로 고른 LOT 은 그 W/O 몫의 생산 POP 반납 수량으로 채운다', async () => {
    const user = userEvent.setup();
    renderReturn({
      workOrders: () => WORK_ORDERS,
      workOrderLots: () => [woLotOf({ fieldReturnPendingQty: 120 })],
      lookup: (lotNo) =>
        jsonResponse(
          lookupOf({ lotId: 541, lotNo, returnableQty: 300, fieldReturnPendingQty: 200 }),
        ),
    });

    await user.click(await screen.findByText('WO-SYN-0011'));
    await user.click(await screen.findByRole('checkbox', { name: t.pc.selectLot(B_S1) }));
    await user.click(screen.getByRole('button', { name: t.pc.addPicked }));

    expect(await screen.findByRole('textbox', { name: t.pc.qtyOf(B_S1) })).toHaveValue('120');
  });
});

describe('W/O 로 찾기 — 생산 POP 반납만 기본(#2798)', () => {
  const WO_PATH = '/production/material-returns/work-orders';
  const woCalls = (sent: { path: string; search: URLSearchParams }[]) =>
    sent.filter((each) => each.path === WO_PATH).map((each) => each.search.get('scope'));
  const lotCalls = (sent: { path: string; search: URLSearchParams }[]) =>
    sent
      .filter((each) => each.path.startsWith(`${WO_PATH}/`) && each.path.endsWith('/lots'))
      .map((each) => each.search.get('scope'));

  it('터치: 기본은 생산 POP 반납 미입고만 묻고, 보기 버튼을 켜면 모두 묻는다', async () => {
    const user = userEvent.setup();
    const { sent } = renderReturn({ workOrders: () => WORK_ORDERS, workOrderLots: () => LOTS });

    const dialog = await openFind(user);
    await within(dialog).findByText('WO-SYN-0011');
    expect(woCalls(sent)).toEqual(['fieldReturn']);

    const toggle = within(dialog).getByRole('button', { name: t.findByWo.showAll });
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await user.click(toggle);
    await waitFor(() => {
      expect(woCalls(sent)).toEqual(['fieldReturn', null]);
    });
    expect(toggle).toHaveAttribute('aria-pressed', 'true');

    await user.click(await within(dialog).findByText('WO-SYN-0011'));
    await within(dialog).findByRole('group', { name: t.findByWo.lotTable.label });
    expect(lotCalls(sent)).toEqual([null]);
  });

  it('터치: 기본 LOT 목록도 생산 POP 반납 미입고만 묻는다', async () => {
    const user = userEvent.setup();
    const { sent } = renderReturn({ workOrders: () => WORK_ORDERS, workOrderLots: () => LOTS });

    const dialog = await openFind(user);
    await user.click(await within(dialog).findByText('WO-SYN-0011'));
    await within(dialog).findByRole('group', { name: t.findByWo.lotTable.label });
    expect(lotCalls(sent)).toEqual(['fieldReturn']);
  });

  it('터치: 생산 POP 반납이 없으면 그렇다고 알리고 보기 버튼을 안내한다', async () => {
    const user = userEvent.setup();
    renderReturn({ workOrders: () => [] });

    const dialog = await openFind(user);
    expect(await within(dialog).findByText(t.findByWo.emptyFieldReturn)).toBeTruthy();
  });

  it('PC: 기본은 생산 POP 반납 미입고만 묻고, 보기 버튼을 켜면 모두 묻는다', async () => {
    rememberPopViewMode('pc');
    const user = userEvent.setup();
    const { sent } = renderReturn({ workOrders: () => WORK_ORDERS, workOrderLots: () => LOTS });

    await screen.findByText('WO-SYN-0011');
    expect(woCalls(sent)).toEqual(['fieldReturn']);
    await user.click(screen.getByRole('button', { name: t.findByWo.showAll }));
    await waitFor(() => {
      expect(woCalls(sent)).toEqual(['fieldReturn', null]);
    });
  });

  it('보기 버튼은 켜지면 강조되고, 다시 끄면 생산 POP 반납만 다시 묻는다', async () => {
    const user = userEvent.setup();
    const { sent } = renderReturn({ workOrders: () => WORK_ORDERS, workOrderLots: () => LOTS });

    const dialog = await openFind(user);
    await within(dialog).findByText('WO-SYN-0011');
    const toggle = within(dialog).getByRole('button', { name: t.findByWo.showAll });
    expect(toggle.className).not.toContain('primary');
    await user.click(toggle);
    await waitFor(() => {
      expect(toggle.className).toContain('primary');
    });
    await user.click(toggle);
    await waitFor(() => {
      expect(toggle).toHaveAttribute('aria-pressed', 'false');
    });
    expect(woCalls(sent).at(-1)).toBe('fieldReturn');
  });

  it('기본 범위에서 검색이 비면 보기 버튼을 안내한다', async () => {
    const user = userEvent.setup();
    renderReturn({ workOrders: () => [] });

    const dialog = await openFind(user);
    await user.click(within(dialog).getByRole('searchbox', { name: t.findByWo.search }));
    const search = await screen.findByRole('dialog', {
      name: messages.popUniform.scan.manualTitle(t.findByWo.search),
    });
    await user.type(within(search).getByRole('textbox'), '0099');
    await user.click(within(search).getByRole('button', { name: messages.popUniform.scan.search }));
    expect(await within(dialog).findByText(t.findByWo.emptySearchFieldReturn('0099'))).toBeTruthy();
  });
});
