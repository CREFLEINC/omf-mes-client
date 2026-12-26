import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { PopIdentityProvider, type PopIdentity } from '../../patterns/pop-identity';
import { PuToastHost } from '../../patterns/pop-uniform';
import { rememberPopViewMode } from '../../patterns/pop-view-mode';
import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { printLabelStub, splitRow } from '../pop-label-print/label-fixtures';
import { demandWorkOrder, FAILED_ISSUE, PRINTED_ISSUE, splitLot } from './split-fixtures';
import type { SplitMaterialLot } from './split-lots';
import { GoodsIssueQrScreen } from './screen';

const t = messages.goodsIssueQr;
const PLANT_ID = 7701;

afterEach(() => {
  delete window.pop;
});

interface Sent {
  path: string;
  search: URLSearchParams;
  body: unknown;
}

const OLD = splitLot({
  lotId: 1,
  goodsIssue: {
    goodsIssueId: 7511,
    goodsIssueNo: 'GI-SYN-7511',
    goodsIssueLineId: 7611,
    lineNo: 1,
  },
  lotNo: 'SYN-ITEM-A|40|261112|100330|0003-S2',
  splitAt: '2026-11-12T07:05:00Z',
});
const FAILED = splitLot({
  lotId: 2,
  goodsIssue: {
    goodsIssueId: 7512,
    goodsIssueNo: 'GI-SYN-7512',
    goodsIssueLineId: 7612,
    lineNo: 1,
  },
  lotNo: 'SYN-ITEM-A|200|261117|100330|0001-S2',
  splitAt: '2026-11-17T02:15:00Z',
  labelIssue: FAILED_ISSUE,
});
const NEW = splitLot({ lotId: 3, splitAt: '2026-11-17T03:05:00Z' });
const DONE = splitLot({
  lotId: 4,
  goodsIssue: {
    goodsIssueId: 7514,
    goodsIssueNo: 'GI-SYN-7514',
    goodsIssueLineId: 7614,
    lineNo: 1,
  },
  lotNo: 'SYN-ITEM-A|100|261117|100330|0001-S4',
  labelIssue: PRINTED_ISSUE,
});

const render = (
  options: {
    unprinted?: SplitMaterialLot[];
    printed?: SplitMaterialLot[];
    listFails?: boolean;
  } = {},
) => {
  const sent: Sent[] = [];
  const unprinted = options.unprinted ?? [OLD, FAILED, NEW];
  let seq = 0;
  const fetch = createStubFetch([
    printLabelStub(
      [...unprinted, DONE].map((lot) => splitRow(lot)),
      (search) => {
        sent.push({ path: '/logistics/print-labels', search, body: null });
      },
    ),
    {
      match: (request) => new URL(request.url).pathname === '/logistics/split-material-lots',
      respond: (request) => {
        const search = new URL(request.url).searchParams;

        sent.push({ path: '/logistics/split-material-lots', search, body: null });

        if (options.listFails === true) return jsonResponse({ message: '실패' }, { status: 500 });

        const items =
          search.get('labelState') === 'PRINTED' ? (options.printed ?? [DONE]) : unprinted;

        return jsonResponse({
          items,
          page: { page: 1, size: 200, total: items.length },
          unprintedCount: unprinted.length,
        });
      },
    },
    {
      match: (request) => new URL(request.url).pathname === '/app/printers',
      respond: () =>
        jsonResponse({
          items: [
            {
              printerName: 'syn-label-printer',
              displayName: '합성 라벨 프린터',
              status: 'READY',
              statusMessage: '대기 중',
              isDefault: true,
              supportedDocumentTypeCodes: ['LABEL'],
            },
          ],
        }),
    },
    {
      match: (request) => new URL(request.url).pathname === '/mdm/code-values',
      respond: () =>
        jsonResponse({
          items: [
            {
              codeValueId: 1,
              codeGroupId: 9,
              code: 'PRINT_FAILURE',
              codeName: '인쇄 실패',
              displayOrder: 1,
              isActive: true,
            },
            {
              codeValueId: 2,
              codeGroupId: 9,
              code: 'DAMAGED',
              codeName: '훼손',
              displayOrder: 2,
              isActive: true,
            },
          ],
          page: { page: 1, size: 50, total: 2 },
        }),
    },
    {
      match: (request) =>
        new URL(request.url).pathname === '/app/document-issues' && request.method === 'POST',
      respond: async (request) => {
        sent.push({
          path: '/app/document-issues',
          search: new URLSearchParams(),
          body: await request.json(),
        });
        seq += 1;

        return jsonResponse(
          {
            items: [
              { documentIssueLogId: 9000 + seq, issueSeq: 1, lotNo: null, printOutcome: 'PENDING' },
            ],
          },
          { status: 201 },
        );
      },
    },
    {
      match: (request) => /:report-print$/u.test(new URL(request.url).pathname),
      respond: async (request) => {
        sent.push({ path: 'report', search: new URLSearchParams(), body: await request.json() });

        return jsonResponse({});
      },
    },
  ]);
  const identity: PopIdentity = {
    terminalId: 7,
    processes: null,
    equipment: null,
    workerNo: '900028',
    plantId: PLANT_ID,
  };

  renderWithProviders(
    <PopIdentityProvider value={identity}>
      <GoodsIssueQrScreen />
      <PuToastHost />
    </PopIdentityProvider>,
    { fetch },
  );

  return { sent };
};

const shellPrints = (fail = false, paper?: { widthMm: number; heightMm: number }) => {
  window.pop = {
    rendition: {
      save: () => (fail ? Promise.reject(new Error('용지 없음')) : Promise.resolve('/tmp/x.tspl')),
    },
    ...(paper === undefined
      ? {}
      : {
          labelMedia: {
            read: () => Promise.resolve({ media: paper }),
            save: () => Promise.resolve({ media: paper }),
            calibrate: () => Promise.resolve(),
          },
        }),
  } as unknown as typeof window.pop;
};

const checkbox = (lotNo: string) => screen.getByRole('checkbox', { name: t.table.choose(lotNo) });
const loaded = () => screen.findByRole('checkbox', { name: t.table.choose(OLD.lotNo) });

describe('P-01-02 분할 LOT 라벨', () => {
  it('Q8 · US2-2 고른 분할 LOT 을 미리 보고 자재 LOT 라벨로 찍는다 — 출고 QR 이 아니다', async () => {
    shellPrints();
    const user = userEvent.setup();
    const { sent } = render();

    await user.click(await screen.findByRole('checkbox', { name: t.table.choose(NEW.lotNo) }));
    await user.click(screen.getByRole('button', { name: t.bar.print(1) }));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByLabelText(NEW.lotNo)).toBeTruthy();
    expect(within(dialog).getByTitle(NEW.parentLot!.lotNo)).toBeTruthy();

    await user.click(within(dialog).getByRole('button', { name: t.preview.print(1) }));

    expect(await screen.findByText(t.result.printed(1))).toBeTruthy();
    await user.click(screen.getByRole('button', { name: t.result.showPrinted }));
    expect(screen.getByRole('tab', { name: t.tabs.printed }).getAttribute('aria-selected')).toBe(
      'true',
    );
    expect(
      sent.filter((each) => each.path === '/app/document-issues').map((each) => each.body),
    ).toEqual([
      {
        documentTypeCode: 'MATERIAL_LOT_LABEL',
        targets: [{ targetTypeCode: 'LOT', targetId: 3, lotId: 3 }],
        printerName: 'syn-label-printer',
      },
    ]);
  });

  it('Q10 · US2-4 인쇄 실패로 남은 LOT 을 고르면 사유 창에서 사유를 골라야 찍는다', async () => {
    shellPrints();
    const user = userEvent.setup();
    const { sent } = render();

    await user.click(await screen.findByRole('checkbox', { name: t.table.choose(FAILED.lotNo) }));

    expect(screen.queryByRole('radio', { name: '훼손' })).toBeNull();
    await user.click(screen.getByRole('button', { name: t.bar.print(1) }));
    const reasonDialog = await screen.findByRole('dialog', { name: t.reasons.title });
    expect(within(reasonDialog).getByText(t.reasons.needFailed(1))).toBeTruthy();
    const confirm = within(reasonDialog).getByRole('button', { name: t.reasons.confirm(1) });
    expect(confirm).toHaveProperty('disabled', true);

    await user.click(await within(reasonDialog).findByRole('radio', { name: '훼손' }));
    await user.click(confirm);
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: t.preview.print(1) }),
    );

    await screen.findByText(t.result.printed(1));
    expect(sent.find((each) => each.path === '/app/document-issues')?.body).toMatchObject({
      reissueReasonCode: 'DAMAGED',
    });
  });

  it('Q9 · US2-3 인쇄가 실패하면 실패를 알리고 남은 장은 보내지 않는다', async () => {
    shellPrints(true);
    const user = userEvent.setup();
    const { sent } = render();

    await user.click(await screen.findByRole('button', { name: t.bar.selectAll(3) }));
    await user.click(screen.getByRole('button', { name: t.bar.print(3) }));
    const reasonDialog = await screen.findByRole('dialog', { name: t.reasons.title });
    await user.click(await within(reasonDialog).findByRole('radio', { name: '훼손' }));
    await user.click(within(reasonDialog).getByRole('button', { name: t.reasons.confirm(3) }));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: t.preview.print(3) }),
    );

    expect(await screen.findByText(t.result.partial(3, 0, 1) + t.result.notSent(2))).toBeTruthy();
    expect(sent.filter((each) => each.path === '/app/document-issues')).toHaveLength(1);
    expect(sent.find((each) => each.path === 'report')?.body).toMatchObject({ outcome: 'FAILED' });
  });

  it('「찍음」은 출고일 기간으로 묻고, 다시 찍으려면 사유가 필요하다', async () => {
    const user = userEvent.setup();
    const { sent } = render();

    await loaded();
    await user.click(screen.getByRole('tab', { name: t.tabs.printed }));

    await user.click(await screen.findByRole('checkbox', { name: t.table.choose(DONE.lotNo) }));
    await user.click(screen.getByRole('button', { name: t.bar.reprint(1) }));
    const reasonDialog = await screen.findByRole('dialog', { name: t.reasons.title });
    expect(within(reasonDialog).getByRole('button', { name: t.bar.reprint(1) })).toHaveProperty(
      'disabled',
      true,
    );
    await user.click(
      within(reasonDialog).getByRole('button', { name: messages.popUniform.dialog.cancel }),
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => {
      expect(sent.some((each) => each.search.get('labelState') === 'PRINTED')).toBe(true);
    });
    const printed = sent.find((each) => each.search.get('labelState') === 'PRINTED');
    expect(printed?.search.has('issuedFrom')).toBe(true);
    expect(printed?.search.has('issuedTo')).toBe(true);
  });
});

describe('P-01-02 자재를 쓸 작업지시', () => {
  it('분할 LOT 묶음 머리에 생산라인을, 미리보기에 작업지시와 생산라인을 보인다', async () => {
    shellPrints();
    const user = userEvent.setup();
    const used = splitLot({
      lotId: 3,
      splitAt: '2026-11-17T03:05:00Z',
      demandWorkOrders: [demandWorkOrder(1, 'SYN-L1'), demandWorkOrder(2, null)],
    });
    render({ unprinted: [OLD, used] });

    await user.click(await screen.findByRole('checkbox', { name: t.table.choose(used.lotNo) }));
    expect(screen.getAllByText(t.group.productionLine('SYN-L1'))).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: t.bar.print(1) }));
    const list = within(
      within(await screen.findByRole('dialog')).getByRole('list', { name: t.preview.workOrders }),
    );
    const [first, second] = list.getAllByRole('listitem');
    expect(first).toHaveTextContent(`SYN-WO-1${t.group.productionLine('SYN-L1')}`);
    expect(second).toHaveTextContent(/^SYN-WO-2$/u);
  });

  it('자재를 쓸 작업지시가 없는 LOT 은 미리보기에 작업지시 칸이 없다', async () => {
    shellPrints();
    const user = userEvent.setup();
    render();

    await user.click(await screen.findByRole('checkbox', { name: t.table.choose(NEW.lotNo) }));
    await user.click(screen.getByRole('button', { name: t.bar.print(1) }));

    const dialog = within(await screen.findByRole('dialog'));
    expect(dialog.queryByText(t.preview.workOrders)).toBeNull();
    expect(screen.queryByText(/^생산라인/u)).toBeNull();
  });
});

describe('P-01-02 체크박스', () => {
  it('#407 분할 LOT 과 남은 원래 LOT 은 따로 고르고, 둘 다 고르면 사유 없이 두 장을 이어 찍는다', async () => {
    shellPrints();
    const user = userEvent.setup();
    const REMAIN = splitLot({
      rowKind: 'REMAINING_PARENT',
      lotId: 7100,
      lotNo: 'SYN-ITEM-A|1000|261117|100330|0001',
      qty: 700,
      parentLot: null,
      destination: null,
      splitAt: NEW.splitAt,
      labelIssue: { ...PRINTED_ISSUE, lastIssuedAt: '2026-11-10T00:00:00Z' },
    });
    const { sent } = render({ unprinted: [NEW, REMAIN] });

    await user.click(await screen.findByRole('checkbox', { name: t.table.choose(NEW.lotNo) }));
    expect(checkbox(REMAIN.lotNo).getAttribute('aria-checked')).toBe('false');
    expect(screen.getByText(t.table.kindRemaining)).toBeTruthy();
    await user.click(checkbox(REMAIN.lotNo));
    expect(checkbox(NEW.lotNo).getAttribute('aria-checked')).toBe('true');

    await user.click(screen.getByRole('button', { name: t.bar.print(2) }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByLabelText(NEW.lotNo)).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: t.preview.next }));
    expect(
      within(dialog).getAllByText(t.preview.kindRemaining, { exact: false }).length,
    ).toBeGreaterThan(0);
    await user.click(within(dialog).getByRole('button', { name: t.preview.print(2) }));

    expect(await screen.findByText(t.result.printed(2) + t.result.remainingHint(1))).toBeTruthy();
    const bodies = sent
      .filter((each) => each.path === '/app/document-issues')
      .map((each) => each.body);
    expect(bodies).toEqual([
      expect.objectContaining({ targets: [{ targetTypeCode: 'LOT', targetId: 3, lotId: 3 }] }),
      expect.not.objectContaining({ reissueReasonCode: expect.anything() }),
    ]);
    expect(bodies[1]).toMatchObject({
      targets: [{ targetTypeCode: 'LOT', targetId: 7100, lotId: 7100 }],
    });
  });
});

describe('P-01-02 출고 라벨 PC 모드', () => {
  beforeEach(() => {
    rememberPopViewMode('pc');
  });

  afterEach(() => {
    globalThis.localStorage.clear();
  });

  it('선택한 분할 LOT 을 F9 로 바로 발행하고, 선택이 없으면 보내지 않는다', async () => {
    shellPrints();
    const user = userEvent.setup();
    const { sent } = render();
    const posts = () => sent.filter((each) => each.path === '/app/document-issues');

    const box = await screen.findByRole('checkbox', { name: t.table.choose(NEW.lotNo) });
    await user.keyboard('{F9}');
    expect(posts()).toHaveLength(0);

    await user.click(box);
    await user.keyboard('{F9}');
    await screen.findByText(messages.popLabelPrint.printed(1));
    expect(posts().map((each) => each.body)).toEqual([
      {
        documentTypeCode: 'MATERIAL_LOT_LABEL',
        targets: [{ targetTypeCode: 'LOT', targetId: 3, lotId: 3 }],
        printerName: 'syn-label-printer',
      },
    ]);
  });

  it('인쇄에 실패했던 LOT 은 사유를 선택해야 발행한다', async () => {
    shellPrints();
    const user = userEvent.setup();
    const { sent } = render();
    const posts = () => sent.filter((each) => each.path === '/app/document-issues');

    await user.click(await screen.findByRole('checkbox', { name: t.table.choose(FAILED.lotNo) }));
    await user.keyboard('{F9}');
    const dialog = await screen.findByRole('dialog', { name: t.reasons.title });
    expect(posts()).toHaveLength(0);

    await user.click(await within(dialog).findByRole('radio', { name: '훼손' }));
    await user.click(within(dialog).getByRole('button', { name: t.reasons.confirm(1) }));
    await screen.findByText(messages.popLabelPrint.printed(1));
    expect(posts()[0]?.body).toMatchObject({ reissueReasonCode: 'DAMAGED' });
  });

  it('미출력과 출력한 라벨 모두 고른 기간으로 조회한다', async () => {
    const user = userEvent.setup();
    const { sent } = render();
    const period = messages.popWorkHistory.period;
    const typeDate = async (name: string, date: string) => {
      const input = screen.getByRole('textbox', { name });

      await user.clear(input);
      await user.type(input, date);
    };

    await loaded();
    await user.click(screen.getByRole('button', { name: period.units.custom }));
    await typeDate(period.to, '2026-11-12');
    await typeDate(period.from, '2026-11-12');
    expect(
      await screen.findByRole('checkbox', { name: t.table.choose(OLD.lotNo) }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: t.table.choose(NEW.lotNo) })).toBeNull();
    expect(sent.at(-1)?.search.get('dateFrom')).toBe('2026-11-12');
    expect(sent.at(-1)?.search.get('dateTo')).toBe('2026-11-12');

    await user.click(screen.getByRole('button', { name: t.pc.states.PRINTED }));
    await typeDate(period.from, '2026-11-01');
    await typeDate(period.to, '2026-11-30');
    await waitFor(() => {
      const last = sent.at(-1)?.search;

      expect(last?.get('labelState')).toBe('PRINTED');
      expect(last?.get('dateFrom')).toBe('2026-11-01');
      expect(last?.get('dateTo')).toBe('2026-11-30');
    });
  });
});
