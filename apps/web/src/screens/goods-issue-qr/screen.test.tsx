import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';

import { PopIdentityProvider, type PopIdentity } from '../../patterns/pop-identity';
import { PuToastHost } from '../../patterns/pop-uniform';
import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { FAILED_ISSUE, PRINTED_ISSUE, splitLot } from './split-fixtures';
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
const unprintedTab = () => screen.getByRole('tab', { name: new RegExp(t.tabs.unprinted, 'u') });

describe('P-01-02 분할 LOT 라벨', () => {
  it('Q7 · US2-1 라벨 안 찍은 분할 LOT 이 건수와 함께 최신순으로 나온다 — 기간 조건 없이 묻는다', async () => {
    const { sent } = render();

    await loaded();
    expect(within(unprintedTab()).getByText('3')).toBeTruthy();
    expect(screen.getByText(t.status.failed(1))).toBeTruthy();
    const rows = screen.getAllByRole('checkbox');
    expect(rows.map((row) => row.getAttribute('aria-label'))).toEqual([
      t.table.choose(NEW.lotNo),
      t.table.choose(FAILED.lotNo),
      t.table.choose(OLD.lotNo),
    ]);
    expect(screen.getAllByTitle(NEW.parentLot!.lotNo).length).toBeGreaterThan(0);
    const list = sent.find((each) => each.search.get('labelState') === 'UNPRINTED');
    expect(list?.search.get('plantId')).toBe(String(PLANT_ID));
    expect(list?.search.has('issuedFrom')).toBe(false);
  });

  it('출고 전에 피킹에서 나눈 소포장은 출고번호 대신 피킹번호로 보인다', async () => {
    const BAG = {
      ...NEW,
      goodsIssue: null,
      pickingOrder: {
        pickingOrderId: 8801,
        pickingOrderNo: 'PK-SYN-0012',
        pickingLineId: 8901,
        lineNo: 1,
      },
    };
    render({ unprinted: [BAG, OLD] });

    await loaded();
    expect(screen.getByText(t.group.picking('PK-SYN-0012', '1'))).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: t.table.choose(BAG.lotNo) })).toBeTruthy();
  });

  it('#458 라벨 뒤 수량이 바뀐 LOT 은 줄 종류 옆에 「수량 변경」을 보인다 — 바뀌지 않은 줄에는 없다', async () => {
    render({ unprinted: [{ ...OLD, labelQtyChanged: true }, NEW] });

    await loaded();
    expect(screen.getAllByText(t.table.qtyChanged)).toHaveLength(1);
    expect(screen.getByText(t.table.qtyChanged).closest('.giq-kind')?.textContent).toContain(
      t.group.split(1),
    );
  });

  it('도착 창고는 목록에 보이지 않고 미리보기에 보인다 — 서버가 만든 「창고 전체」 자리는 위치 코드 대신 이름으로', async () => {
    shellPrints();
    const user = userEvent.setup();
    const WHOLE = {
      ...NEW,
      destination: {
        warehouseCode: 'WH22',
        locationCode: 'FRRD-SYS-WHOLE',
        systemRoleCode: 'WAREHOUSE_WHOLE' as const,
      },
    };
    render({ unprinted: [WHOLE, OLD] });

    await loaded();
    const roleName = messages.warehouseLocation.values.systemRoles.WAREHOUSE_WHOLE;
    expect(screen.queryByText(new RegExp(`WH22 ${roleName}`, 'u'))).toBeNull();
    expect(screen.queryByText(/WH-P1 S220-WIP/u)).toBeNull();

    const previewOf = async (lotNo: string) => {
      await user.click(screen.getByRole('checkbox', { name: t.table.choose(lotNo) }));
      await user.click(screen.getByRole('button', { name: t.bar.print(1) }));
      return screen.findByRole('dialog');
    };

    const whole = await previewOf(NEW.lotNo);
    expect(within(whole).getByText(new RegExp(`WH22 ${roleName}`, 'u'))).toBeTruthy();
    expect(within(whole).queryByText(/FRRD-SYS-WHOLE/u)).toBeNull();
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    await user.click(screen.getByRole('checkbox', { name: t.table.choose(NEW.lotNo) }));

    const coded = await previewOf(OLD.lotNo);
    expect(within(coded).getByText(/WH-P1 S220-WIP/u)).toBeTruthy();
  });

  it('US2-5 미발행이 없으면 건수 0 과 빈 안내를 보인다', async () => {
    render({ unprinted: [] });

    expect(await screen.findByText(t.empty.unprintedTitle)).toBeTruthy();
    expect(within(unprintedTab()).getByText('0')).toBeTruthy();
  });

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

  it('찾는 번호가 다른 보기에 있으면 그 사실과 옮겨 갈 단추를 보인다', async () => {
    const user = userEvent.setup();
    render();

    await loaded();
    await user.type(screen.getByRole('textbox', { name: t.search.label }), DONE.lotNo);

    expect(await screen.findByText(t.empty.searchInPrinted(DONE.lotNo))).toBeTruthy();
    await user.click(screen.getByRole('button', { name: t.empty.showInPrinted }));
    expect(await screen.findByRole('checkbox', { name: t.table.choose(DONE.lotNo) })).toBeTruthy();
  });

  it('목록을 받지 못하면 건수를 「?」로 두고 다시 불러오기를 보인다 — 「없음」으로 말하지 않는다', async () => {
    render({ listFails: true });

    expect(await screen.findByText(t.empty.loadFailedTitle)).toBeTruthy();
    expect(within(unprintedTab()).getByText('?')).toBeTruthy();
    expect(screen.queryByText(t.empty.unprintedTitle)).toBeNull();
  });

  it('FR-010 출고 QR(라인·파렛트) 발행은 없다', async () => {
    render();

    await loaded();
    expect(screen.queryByText(/출고 QR 발행|파렛트/u)).toBeNull();
    expect(screen.getByRole('heading', { name: t.title })).toBeTruthy();
  });
});

describe('P-01-02 체크박스', () => {
  it('전체 선택은 보이는 줄을 모두 고르고, 푸는 것은 [선택 해제]가 한다', async () => {
    const user = userEvent.setup();
    render();

    await user.click(await screen.findByRole('button', { name: t.bar.selectAll(3) }));
    expect(checkbox(OLD.lotNo).getAttribute('aria-checked')).toBe('true');
    expect(checkbox(NEW.lotNo).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('button', { name: t.bar.selectAll(3) })).toHaveProperty(
      'disabled',
      true,
    );

    await user.click(screen.getByRole('button', { name: t.bar.clearSelection }));
    expect(checkbox(OLD.lotNo).getAttribute('aria-checked')).toBe('false');
  });

  it('정렬을 바꾸면 분할 시각 차례가 뒤집힌다 — 찍는 차례와는 따로다', async () => {
    const user = userEvent.setup();
    render();

    await loaded();
    await user.click(screen.getByRole('tab', { name: t.order.newest }));
    expect(screen.getAllByRole('checkbox').map((row) => row.getAttribute('aria-label'))).toEqual([
      t.table.choose(NEW.lotNo),
      t.table.choose(FAILED.lotNo),
      t.table.choose(OLD.lotNo),
    ]);
  });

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

  it('#407 남은 원래 LOT 만 고르면 분할 LOT 은 골라지지 않는다', async () => {
    const user = userEvent.setup();
    const REMAIN = splitLot({
      rowKind: 'REMAINING_PARENT',
      lotId: 7100,
      lotNo: 'SYN-ITEM-A|1000|261117|100330|0001',
      parentLot: null,
      splitAt: NEW.splitAt,
      labelIssue: { ...PRINTED_ISSUE, lastIssuedAt: '2026-11-10T00:00:00Z' },
    });
    render({ unprinted: [NEW, REMAIN] });

    await user.click(await screen.findByRole('checkbox', { name: t.table.choose(REMAIN.lotNo) }));
    expect(checkbox(NEW.lotNo).getAttribute('aria-checked')).toBe('false');
    expect(checkbox(REMAIN.lotNo).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('button', { name: t.bar.print(1) })).toBeTruthy();
  });

  it('50×30 라벨지에서 남은 원래 LOT 을 찍으면 미리보기가 잔량 판이고, LOT 라벨 옆에 붙이라고 알린다', async () => {
    shellPrints(false, { widthMm: 50, heightMm: 30 });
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
    render({ unprinted: [REMAIN] });

    await user.click(await screen.findByRole('checkbox', { name: t.table.choose(REMAIN.lotNo) }));
    await user.click(screen.getByRole('button', { name: t.bar.print(1) }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('REMAINING QTY')).toBeTruthy();
    expect(within(dialog).getByText('700')).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: t.preview.print(1) }));

    expect(
      await screen.findByText(t.result.printed(1) + t.result.remainingBesideHint(1)),
    ).toBeTruthy();
  });
});
