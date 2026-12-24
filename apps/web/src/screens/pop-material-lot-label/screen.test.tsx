import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  HARNESS_NOW,
  PLANT_ID,
  WORKER_NO,
  group,
  lot,
  renderLabelScreen,
  sentTo,
  type HarnessOptions,
} from './screen-harness';

const t = messages.popMaterialLotLabel;
const tp = t.precreate;
const tc = tp.threeCols;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(HARNESS_NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

const supplierList = async (): Promise<HTMLElement> =>
  screen.findByRole('list', { name: tc.suppliers });

const supplierButton = async (name: string): Promise<HTMLElement> =>
  within(await supplierList()).getByRole('button', { name: new RegExp(name, 'u') });

const itemTable = async (): Promise<HTMLElement> => screen.findByRole('group', { name: tc.items });

const itemButton = async (itemCode: string): Promise<HTMLElement> =>
  within(await itemTable()).findByRole('button', { name: itemCode });

const itemRow = async (itemCode: string): Promise<HTMLElement> =>
  (await itemButton(itemCode)).closest('tr') as HTMLElement;

const SUPPLIER_OF: Record<string, string> = {
  'SYN-ITEM-01': '합성 공급사 가',
  'SYN-ITEM-02': '합성 공급사 나',
};

const pickPair = async (
  user: ReturnType<typeof userEvent.setup>,
  itemCode = 'SYN-ITEM-01',
  supplierName = SUPPLIER_OF[itemCode] ?? '합성 공급사 가',
): Promise<void> => {
  await user.click(await supplierButton(supplierName));
  await user.click(await itemButton(itemCode));
};

const lotTable = (tabName: string): HTMLElement => screen.getByRole('group', { name: tabName });

const bodyRows = (tabName: string): HTMLElement[] =>
  within(lotTable(tabName)).getAllByRole('row').slice(1);

const checkboxes = (): HTMLElement[] => screen.queryAllByRole('checkbox', { name: /\|/u });

const withShare = (creatable: number, over: Partial<HarnessOptions> = {}): HarnessOptions => ({
  shares: {
    '8201:8601': {
      creatable,
      lotQty: 100,
      package: { uomId: 8403, uomCode: '롤', uomName: '롤', count: 10, qtyPerPackage: 10 },
      po: { purchaseOrderLineId: 7101, purchaseOrderNo: 'SYN-PO-07', lineNo: 1 },
    },
  },
  ...over,
});

describe('FR-010 세 칸 · FR-011 공급사 칸 → 품목 표 — 서버 쪽 · 찾기', () => {
  it('Q16b FR-010 공급사 칸은 material-lot-suppliers 를 단말 공장 · 쪽으로 부르고 「미출력 N」(만든 것 + 만들 몫)을 적는다', async () => {
    const { sent } = renderLabelScreen(withShare(37));

    const button = await supplierButton('합성 공급사 가');
    expect(button).toHaveTextContent(`합성 공급사 가${tp.chipUnprinted(39)}`);
    expect(button).not.toHaveTextContent('SYN-P-01');

    const asked = sentTo(sent, '/logistics/material-lot-suppliers')[0];
    expect(asked?.search.get('plantId')).toBe(String(PLANT_ID));
    expect(asked?.search.get('page')).toBe('1');
    expect(Number(asked?.search.get('size'))).toBeGreaterThan(0);
    expect(sentTo(sent, '/logistics/material-lot-pairs')).toHaveLength(0);
    expect(sentTo(sent, '/logistics/material-lots')).toHaveLength(0);
    expect(sentTo(sent, '/logistics/waiting-material-lots')).toHaveLength(0);
    expect(screen.getByText(tc.pickSupplier)).toBeInTheDocument();
  });

  it('Q16b FR-010 공급사를 고르면 품목 표 = pairs?supplierId — 품목 · 미출력 · 출력됨(최근 발행일), 만들지 않는다', async () => {
    const user = userEvent.setup();
    const { sent } = renderLabelScreen(
      withShare(37, {
        groups: [
          group(
            [
              lot(9001),
              lot(9002),
              lot(9003, {
                lastLabelIssue: {
                  issueSeq: 1,
                  issuedAt: '2026-11-10T01:12:00Z',
                  printOutcome: 'SUCCEEDED',
                },
              }),
            ],
            { inspectionRequired: true },
          ),
          group([], {
            itemId: 8603,
            itemCode: 'SYN-ITEM-03',
            itemName: '합성 품목 다',
          }),
        ],
      }),
    );

    await user.click(await supplierButton('합성 공급사 가'));
    const asked = await waitFor(() => {
      const found = sentTo(sent, '/logistics/material-lot-pairs')[0];
      expect(found).toBeDefined();

      return found;
    });
    expect(asked?.search.get('supplierId')).toBe('8201');
    expect(asked?.search.get('plantId')).toBe(String(PLANT_ID));

    const table = await itemTable();
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((each) => each.textContent),
    ).toEqual([tc.columns.item, tc.columns.unprinted, tc.columns.printed]);
    const cells = within(await itemRow('SYN-ITEM-01'))
      .getAllByRole('cell')
      .map((each) => each.textContent);
    expect(cells).toEqual(['SYN-ITEM-01합성 품목 가', tp.sheets(39), `${tp.sheets(1)}11-10`]);
    const idle = within(await itemRow('SYN-ITEM-03'))
      .getAllByRole('cell')
      .map((each) => each.textContent);
    expect(idle).toEqual(['SYN-ITEM-03합성 품목 다', '–', '–']);
    expect(screen.getByRole('heading', { name: tc.itemsOf('합성 공급사 가') })).toBeInTheDocument();
    expect(sentTo(sent, '/logistics/material-lots')).toHaveLength(0);
    expect(screen.getByText(tc.pickItem)).toBeInTheDocument();
  });

  it('Q16b FR-021 번호가 아닌 글자는 찾기 — 공급사 칸 · 품목 표를 함께 서버 q 로 거르고, 없으면 그렇게 말한다', async () => {
    const user = userEvent.setup();
    const { sent } = renderLabelScreen({
      groups: [
        ...[
          group([], { itemId: 8603, itemCode: 'SYN-ITEM-03', itemName: '합성 필름' }),
          group([], { itemId: 8604, itemCode: 'SYN-ITEM-04', itemName: '합성 테이프' }),
        ],
        group([], {
          supplierId: 8202,
          supplierCode: 'SYN-P-02',
          supplierName: '합성 공급사 나',
          itemId: 8602,
          itemCode: 'SYN-ITEM-02',
          itemName: '합성 상자',
        }),
      ],
    });

    await user.click(await supplierButton('합성 공급사 가'));
    await waitFor(async () =>
      expect(within(await itemTable()).getAllByRole('row')).toHaveLength(3),
    );

    const field = screen.getByRole('textbox', { name: tp.scanLabel });
    await user.type(field, '필름{Enter}');

    await waitFor(() =>
      expect(sentTo(sent, '/logistics/material-lot-suppliers').at(-1)?.search.get('q')).toBe(
        '필름',
      ),
    );
    await waitFor(() =>
      expect(sentTo(sent, '/logistics/material-lot-pairs').at(-1)?.search.get('q')).toBe('필름'),
    );
    expect(sentTo(sent, '/logistics/material-lot-pairs').at(-1)?.search.get('supplierId')).toBe(
      '8201',
    );
    await waitFor(() =>
      expect(
        within(screen.getByRole('list', { name: tc.suppliers })).getAllByRole('button'),
      ).toHaveLength(1),
    );
    await waitFor(async () =>
      expect(within(await itemTable()).getAllByRole('row')).toHaveLength(2),
    );
    expect(await itemButton('SYN-ITEM-03')).toBeInTheDocument();

    await user.clear(field);
    await user.type(field, '없는말{Enter}');
    expect(await screen.findByText(tc.noMatchSuppliers)).toBeInTheDocument();
    expect(await screen.findByText(tc.emptyItems)).toBeInTheDocument();
  });

  it('FR-010 화면을 열기만 해서는 고르지 않는다 — 고르기 전에는 LOT 을 만들지 않는다', async () => {
    const { sent } = renderLabelScreen(withShare(5));

    await supplierList();
    expect(screen.getByText(tc.pickSupplier)).toBeInTheDocument();
    expect(screen.getByText(tc.pickItem)).toBeInTheDocument();
    expect(sentTo(sent, '/logistics/material-lots')).toHaveLength(0);
  });

  it('FR-010 20초 다시 받기는 없다 — 가만히 두면 목록을 다시 부르지 않는다', async () => {
    vi.useRealTimers();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(HARNESS_NOW);
    const { sent } = renderLabelScreen();

    await waitFor(() => expect(sentTo(sent, '/logistics/material-lot-suppliers')).toHaveLength(1));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(sentTo(sent, '/logistics/material-lot-suppliers')).toHaveLength(1);
  });

  it('FR-010 ⛔ 단말의 공장을 모르면 목록을 부르지 않는다', async () => {
    const { sent } = renderLabelScreen({ identity: { plantId: null } });

    expect(await screen.findByText(t.work.noPlant)).toBeInTheDocument();
    expect(sentTo(sent, '/logistics/material-lot-suppliers')).toHaveLength(0);
    expect(sentTo(sent, '/logistics/material-lot-pairs')).toHaveLength(0);
  });
});

describe('FR-014 탭 넷 — 출력됨(입하 전) · 입하된 LOT · 폐기 LOT', () => {
  it('US4-4 출력됨 탭은 출력했지만 입하 전 LOT — 고르면 [재인쇄] · [폐기]가 켜지고 사유를 고른다', async () => {
    const user = userEvent.setup();
    const { sent } = renderLabelScreen();

    await pickPair(user);
    await user.click(await screen.findByRole('tab', { name: tp.tabs.PRINTED }));
    await waitFor(() => expect(checkboxes()).toHaveLength(1));
    expect(sentTo(sent, '/logistics/material-lots').at(-1)?.search.get('tab')).toBe('PRINTED');

    const row = bodyRows(tp.tabs.PRINTED)[0] as HTMLElement;
    expect(row).toHaveTextContent('|0003');
    expect(row).toHaveTextContent(t.table.issuedSeq(1));
    expect(row).toHaveTextContent('11-11 08:12');
    expect(screen.getByText(tp.tabNotes.PRINTED)).toBeInTheDocument();

    await user.click(row);
    expect(screen.getByRole('button', { name: t.bar.void(1) })).toBeEnabled();
    expect(screen.getByRole('button', { name: t.reprint.action(1) })).toBeDisabled();
    await user.click(screen.getByRole('radio', { name: '훼손' }));
    expect(screen.getByRole('button', { name: t.reprint.action(1) })).toBeEnabled();
  });
});

describe('FR-021 번호 스캔 찾기', () => {
  it('US4-5 FR-010 세 칸 출력한 LOT 번호를 스캔하면 공급사 칸 · 품목 표 모두 골라 두고 출력됨 탭 맨 위에 골라 둔다 — 사유를 골라 재인쇄', async () => {
    const user = userEvent.setup();
    const { sent } = renderLabelScreen();

    await supplierList();
    await user.type(
      screen.getByRole('textbox', { name: tp.scanLabel }),
      'SYN-ITEM-01|1000|261111|SYN-P-01|0003{Enter}',
    );

    expect(
      await screen.findByText((text) => text.startsWith(tp.lookup.found(tp.tabs.PRINTED))),
    ).toBeInTheDocument();
    expect(sentTo(sent, '/logistics/material-lots/lookup')[0]?.search.get('plantId')).toBe(
      String(PLANT_ID),
    );
    await waitFor(() =>
      expect(screen.getByRole('checkbox', { name: /\|0003 /u })).toHaveAttribute(
        'aria-checked',
        'true',
      ),
    );
    expect(screen.getByRole('tab', { name: tp.tabs.PRINTED })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(bodyRows(tp.tabs.PRINTED)[0]).toHaveTextContent(tp.lookup.chip);
    expect(screen.getByText((text) => text.endsWith(tp.lookup.foundReprint))).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: '훼손' })).toBeInTheDocument();
    expect(await supplierButton('합성 공급사 가')).toHaveAttribute('aria-pressed', 'true');
    expect(await itemRow('SYN-ITEM-01')).toHaveClass('is-open');
    expect(sentTo(sent, '/logistics/material-lot-pairs').at(-1)?.search.get('supplierId')).toBe(
      '8201',
    );
  });
});

describe('FR-015 일괄 출력 — 장수만큼 차례대로', () => {
  type Shell = (...args: unknown[]) => Promise<string>;
  const installShell = (): void => {
    const save = vi.fn<Shell>(async () => 'C:/syn/label.prn');
    window.pop = { rendition: { save } } as unknown as typeof window.pop;
  };

  afterEach(() => {
    delete window.pop;
  });

  const openBulk = async (user: ReturnType<typeof userEvent.setup>): Promise<HTMLElement> => {
    await user.click(await screen.findByRole('button', { name: tp.bulk.action }));

    return screen.findByRole('dialog', { name: tp.bulk.title });
  };

  const typeCount = async (
    user: ReturnType<typeof userEvent.setup>,
    dialog: HTMLElement,
    count: number,
  ): Promise<void> => {
    const field = within(dialog).getByRole('textbox', { name: tp.bulk.count });
    await user.clear(field);
    await user.type(field, String(count));
  };

  const printedIds = (sent: ReturnType<typeof renderLabelScreen>['sent']): number[] =>
    sentTo(sent, '/app/document-issues').map(
      (entry) => (entry.body as { targets: { lotId: number }[] }).targets[0]?.lotId ?? 0,
    );

  it('US4-1 SC-006 장수 10 → 미출력 차례 1~10 을 미리 보기 뒤 차례대로 찍는다', async () => {
    const user = userEvent.setup();
    installShell();
    const { sent } = renderLabelScreen(withShare(40));

    await pickPair(user);
    await waitFor(() => expect(checkboxes().length).toBeGreaterThan(0));
    const dialog = await openBulk(user);
    await typeCount(user, dialog, 10);
    expect(within(dialog).getByText(tp.bulk.rangeValue(10))).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: tp.bulk.submit(10) }));

    const preview = await screen.findByRole('dialog', { name: t.preview.title });
    await user.click(within(preview).getByRole('button', { name: t.preview.print(10) }));
    await waitFor(() => expect(printedIds(sent)).toHaveLength(10));

    expect(
      sentTo(sent, '/logistics/material-lots').some(
        (entry) => entry.search.get('page') === '1' && entry.search.get('size') === '10',
      ),
    ).toBe(true);
    const ids = printedIds(sent);
    expect(ids.slice(0, 2)).toEqual([9001, 9002]);
    expect([...ids].sort((a, b) => a - b)).toEqual(ids);
  });

  it('US4-1a 다시 장수 10 을 넣으면 남은 미출력의 앞 10개(차례 11~20)를 찍는다', async () => {
    const user = userEvent.setup();
    installShell();
    const { sent } = renderLabelScreen(withShare(40));

    await pickPair(user);
    await waitFor(() => expect(checkboxes().length).toBeGreaterThan(0));
    for (const round of [1, 2]) {
      const dialog = await openBulk(user);
      await typeCount(user, dialog, 10);
      await user.click(within(dialog).getByRole('button', { name: tp.bulk.submit(10) }));
      const preview = await screen.findByRole('dialog', { name: t.preview.title });
      await user.click(within(preview).getByRole('button', { name: t.preview.print(10) }));
      await waitFor(() => expect(printedIds(sent)).toHaveLength(10 * round));
      await waitFor(() =>
        expect(screen.queryByRole('button', { name: t.bar.confirm })).not.toBeInTheDocument(),
      );
    }

    const ids = printedIds(sent);
    expect(new Set(ids).size).toBe(20);
    expect(Math.min(...ids.slice(10))).toBeGreaterThan(Math.max(...ids.slice(0, 10)));
  });

  it('US4-1b 미출력보다 많이 넣으면(50 > 42) 최대를 말하고 찍지 않는다', async () => {
    const user = userEvent.setup();
    const { sent } = renderLabelScreen(withShare(40));

    await pickPair(user);
    await waitFor(() => expect(checkboxes().length).toBeGreaterThan(0));
    const dialog = await openBulk(user);
    await typeCount(user, dialog, 50);

    expect(within(dialog).getByText(tp.bulk.over(42))).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: tp.bulk.submitIdle })).toBeDisabled();
    expect(sentTo(sent, '/app/document-issues')).toHaveLength(0);
  });

  it('US4-1c 만들어진 것보다 많이 넣으면(30) 모자란 몫을 먼저 만들고 30장을 모은다', async () => {
    const user = userEvent.setup();
    const { sent, shares } = renderLabelScreen(withShare(40));

    await pickPair(user);
    await waitFor(() => expect(checkboxes().length).toBeGreaterThan(0));
    expect(shares['8201:8601']?.creatable).toBe(27);
    const dialog = await openBulk(user);
    await typeCount(user, dialog, 30);
    expect(within(dialog).getByText(tp.bulk.createValue(15))).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: tp.bulk.submit(30) }));

    expect(
      within(await screen.findByRole('dialog', { name: t.preview.title })).getByRole('button', {
        name: t.preview.print(30),
      }),
    ).toBeInTheDocument();
    expect(shares['8201:8601']?.creatable).toBe(12);
    expect(
      sentTo(sent, '/logistics/material-lots').some((entry) => entry.search.get('size') === '30'),
    ).toBe(true);
  });
});

describe('FR-016 · FR-017 [수정] — 출력 전 수량 · 포장 고치기', () => {
  const ROLL_SHARE = withShare(3);

  const openRevise = async (
    user: ReturnType<typeof userEvent.setup>,
    lotNoPart: RegExp,
  ): Promise<HTMLElement> => {
    const row = screen.getByRole('checkbox', { name: lotNoPart }).closest('tr') as HTMLElement;
    await user.click(within(row).getByRole('button', { name: tp.revise.action }));

    return screen.findByRole('dialog', { name: tp.revise.title });
  };

  it('US3-1 100 EA · 롤 10 × 10 을 롤 8 × 10 으로 고치면 재고량이 80 을 따르고, 저장하면 번호를 새로 받는다', async () => {
    const user = userEvent.setup();
    const { sent } = renderLabelScreen(ROLL_SHARE);

    await pickPair(user);
    await waitFor(() => expect(checkboxes()).toHaveLength(5));
    const autoRow = bodyRows(tp.tabs.UNPRINTED)[2] as HTMLElement;
    const lotNo = within(autoRow).getByTitle(/\|/u).textContent ?? '';
    await user.click(within(autoRow).getByRole('button', { name: tp.revise.action }));
    const dialog = await screen.findByRole('dialog', { name: tp.revise.title });

    const count = within(dialog).getByRole('textbox', { name: tp.revise.packageCount });
    await user.clear(count);
    await user.type(count, '8');
    expect(within(dialog).getByRole('textbox', { name: tp.revise.qty })).toHaveValue('80');
    expect(within(dialog).getByText(tp.revise.renumber)).toBeInTheDocument();
    expect(
      within(dialog).getByText(lotNo.replace('|100|', '|80|').replace(/\|\d+$/u, '|NNNN')),
    ).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: tp.revise.save }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: tp.revise.title })).toBeNull());

    const [revise] = sent.filter((entry) => entry.path.endsWith(':revise'));
    expect(revise?.body).toEqual({
      qty: 80,
      package: { uomId: 8403, count: 8, qtyPerPackage: 10 },
    });
    expect(revise?.headers.get('X-Worker-No')).toBe(WORKER_NO);
    expect(revise?.headers.get('Idempotency-Key')).not.toBeNull();
    await waitFor(() => expect(bodyRows(tp.tabs.UNPRINTED)[2]).toHaveTextContent('|80|'));
  });

  it('포장 수를 비우면 포장 없이 저장한다 — 재고량은 곱으로 보이던 값 그대로(사용자 2026-12-01)', async () => {
    const user = userEvent.setup();
    const { sent } = renderLabelScreen(ROLL_SHARE);

    await pickPair(user);
    await waitFor(() => expect(checkboxes()).toHaveLength(5));
    const autoRow = bodyRows(tp.tabs.UNPRINTED)[2] as HTMLElement;
    await user.click(within(autoRow).getByRole('button', { name: tp.revise.action }));
    const dialog = await screen.findByRole('dialog', { name: tp.revise.title });

    await user.clear(within(dialog).getByRole('textbox', { name: tp.revise.packageCount }));
    expect(within(dialog).getByRole('textbox', { name: tp.revise.qty })).toHaveValue('100');
    expect(within(dialog).getByRole('textbox', { name: tp.revise.qtyPerPackage })).toHaveValue(
      '10',
    );

    await user.click(within(dialog).getByRole('button', { name: tp.revise.save }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: tp.revise.title })).toBeNull());
    const [revise] = sent.filter((entry) => entry.path.endsWith(':revise'));
    expect(revise?.body).toEqual({ qty: 100, package: null });
  });

  it('US3-3 서버가 409 ALREADY_PRINTED 로 거절하면 알리고 목록을 다시 받는다', async () => {
    const user = userEvent.setup();
    const { sent } = renderLabelScreen({ reviseFail: { status: 409, code: 'ALREADY_PRINTED' } });

    await pickPair(user);
    await waitFor(() => expect(checkboxes()).toHaveLength(2));
    const asked = sentTo(sent, '/logistics/material-lots').length;
    const dialog = await openRevise(user, /\|0001 /u);
    await user.click(within(dialog).getByRole('button', { name: tp.revise.save }));

    expect(await screen.findByText(tp.revise.alreadyPrinted)).toBeInTheDocument();
    await waitFor(() =>
      expect(sentTo(sent, '/logistics/material-lots').length).toBeGreaterThan(asked),
    );
  });
});
