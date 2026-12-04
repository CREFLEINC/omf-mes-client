import { messages } from '@omf-mes/i18n';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';

import { PopIdentityProvider, type PopIdentity } from '../../patterns/pop-identity';
import { PuToastHost } from '../../patterns/pop-uniform';
import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { PRINTED_ISSUE, adjustedLot } from './adjusted-fixtures';
import type { AdjustedLotLabel } from './adjusted-lots';
import { PopAdjustedLotLabelScreen } from './screen';

/* P-06-04 수량 변경 라벨(omf-all-around#408). 합성값만 쓴다. */

const t = messages.popAdjustedLotLabel;
const LIST_PATH = '/inventory/adjusted-lot-labels';

afterEach(() => {
  delete window.pop;
});

interface Sent {
  path: string;
  search: URLSearchParams;
  body: unknown;
}

const MATERIAL = adjustedLot({ lotId: 1, lotNo: 'SYN-ADJ-M-0001' });
const PRODUCTION = adjustedLot({
  lotId: 2,
  lotNo: 'SYN-ADJ-P-0001',
  lotTypeCode: 'PRODUCTION',
  documentTypeCode: 'PRODUCTION_LOT_LABEL',
  item: { itemId: 8202, itemCode: 'SYN-ITEM-P', itemName: '합성 제품' },
  qty: 90,
  previousQty: 100,
  supplier: null,
  workOrderNo: 'WO-SYN-0001',
  adjustment: {
    inventoryAdjustmentNo: 'IA-SYN-0002',
    reasonCode: 'COUNT_DIFF',
    reasonName: '실사 차이',
    fromCount: true,
    adjustedAt: '2026-12-01T02:00:00Z',
  },
});
const DONE = adjustedLot({ lotId: 4, lotNo: 'SYN-ADJ-M-0002', labelIssue: PRINTED_ISSUE });

interface RenderOptions {
  pending?: AdjustedLotLabel[];
  done?: AdjustedLotLabel[];
  warehouseId?: number | null;
  /** 발행 응답 — 없으면 목록 수량 그대로. */
  issue?: (lotId: number) => Response;
}

const render = (options: RenderOptions = {}) => {
  const sent: Sent[] = [];
  const pending = options.pending ?? [MATERIAL, PRODUCTION];
  const done = options.done ?? [DONE];
  let seq = 0;
  const fetch = createStubFetch([
    {
      match: (request) => new URL(request.url).pathname === LIST_PATH,
      respond: (request) => {
        const search = new URL(request.url).searchParams;
        const lotNo = search.get('lotNo');

        sent.push({ path: LIST_PATH, search, body: null });

        const items = (search.get('labelState') === 'DONE' ? done : pending).filter(
          (lot) => lotNo === null || lot.lotNo.includes(lotNo),
        );

        return jsonResponse({
          items,
          page: { page: 1, size: 200, total: items.length },
          pendingCount: pending.length,
        });
      },
    },
    {
      match: (request) => new URL(request.url).pathname === '/mdm/warehouses',
      respond: () =>
        jsonResponse({
          items: [{ warehouseId: 12, warehouseCode: 'WH-SYN', warehouseName: '합성 창고' }],
          page: { page: 1, size: 50, total: 1 },
        }),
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
              code: 'STOCK_ADJUSTMENT',
              codeName: '재고 조정·실사',
              displayOrder: 0,
              isActive: true,
            },
            {
              codeValueId: 2,
              codeGroupId: 9,
              code: 'DAMAGED',
              codeName: '훼손',
              displayOrder: 1,
              isActive: true,
            },
          ],
          page: { page: 1, size: 50, total: 2 },
        }),
    },
    {
      match: (request) =>
        /\/inventory\/adjusted-lot-labels\/\d+:issue$/u.test(new URL(request.url).pathname),
      respond: async (request) => {
        const path = new URL(request.url).pathname;
        const lotId = Number(/\/(\d+):issue$/u.exec(path)?.[1]);

        sent.push({
          path: 'issue',
          search: new URLSearchParams(),
          body: { lotId, ...(await request.json()) },
        });
        seq += 1;

        if (options.issue !== undefined) return options.issue(lotId);

        const lot = [...pending, ...done].find((each) => each.lotId === lotId);

        return jsonResponse(
          {
            documentIssueLogId: 9000 + seq,
            documentTypeCode: lot?.documentTypeCode ?? 'MATERIAL_LOT_LABEL',
            issueSeq: (lot?.labelIssue?.lastIssueSeq ?? 0) + 1,
            lotNo: lot?.lotNo ?? '',
            qty: lot?.qty ?? 0,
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
    plantId: 7701,
    warehouseId: options.warehouseId === undefined ? 12 : options.warehouseId,
  };

  renderWithProviders(
    <PopIdentityProvider value={identity}>
      <PopAdjustedLotLabelScreen />
      <PuToastHost />
    </PopIdentityProvider>,
    { fetch },
  );

  return { sent };
};

const shellPrints = () => {
  const printed: string[] = [];

  window.pop = {
    rendition: {
      save: (bytes: Uint8Array) => {
        printed.push(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''));

        return Promise.resolve('/tmp/x.tspl');
      },
    },
  } as unknown as typeof window.pop;

  return printed;
};

const checkbox = (lotNo: string) => screen.getByRole('checkbox', { name: t.table.choose(lotNo) });
const loaded = () => screen.findByRole('checkbox', { name: t.table.choose(MATERIAL.lotNo) });
const pendingTab = () => screen.getByRole('tab', { name: new RegExp(t.tabs.pending, 'u') });
const issues = (sent: Sent[]) =>
  sent.filter((each) => each.path === 'issue').map((each) => each.body);

describe('P-06-04 수량 변경 라벨', () => {
  it('단말 창고를 고정으로 보이고, 출력 대기 LOT 을 예전 → 지금 수량과 조정 사유로 보인다', async () => {
    const { sent } = render();

    await loaded();
    expect(await screen.findByText('WH-SYN')).toBeTruthy();
    expect(within(pendingTab()).getByText('2')).toBeTruthy();
    expect(screen.getAllByRole('checkbox').map((row) => row.getAttribute('aria-label'))).toEqual([
      t.table.choose(MATERIAL.lotNo),
      t.table.choose(PRODUCTION.lotNo),
    ]);
    expect(screen.getByLabelText(t.table.previous('500 EA'))).toBeTruthy();
    expect(screen.getByText('480 EA')).toBeTruthy();
    expect(screen.getByText('운반 파손')).toBeTruthy();
    expect(screen.getByText(t.table.fromCount)).toBeTruthy();
    /* 창고는 서버가 단말 것으로 정한다 — 화면이 보내지 않는다. */
    const list = sent.find((each) => each.path === LIST_PATH);
    expect(list?.search.get('warehouseId')).toBeNull();
    expect(list?.search.get('labelState')).toBe('PENDING');
  });

  it('창고가 지정되지 않은 POP 은 안내만 보이고 목록을 부르지 않는다', async () => {
    const { sent } = render({ warehouseId: null });

    expect(await screen.findByText(t.warehouse.missingTitle)).toBeTruthy();
    expect(sent.filter((each) => each.path === LIST_PATH)).toHaveLength(0);
    expect(screen.queryByRole('button', { name: t.bar.printNone })).toBeNull();
  });

  it('출력 대기가 없으면 빈 안내를 보인다', async () => {
    render({ pending: [] });

    expect(await screen.findByText(t.empty.pendingTitle)).toBeTruthy();
  });

  it('고른 LOT 을 사유 없이 지금 수량으로 찍는다 — 자재는 자재 LOT 라벨, 생산은 생산 LOT 라벨', async () => {
    const printed = shellPrints();
    const user = userEvent.setup();
    const { sent } = render();

    await user.click(await screen.findByRole('button', { name: t.bar.selectAll(2) }));
    await user.click(screen.getByRole('button', { name: t.bar.print(2) }));

    expect(await screen.findByText(t.result.printed(2))).toBeTruthy();
    expect(issues(sent)).toEqual([
      { lotId: 1, printerName: 'syn-label-printer' },
      { lotId: 2, printerName: 'syn-label-printer' },
    ]);
    expect(printed[0]).toContain('SYN-ADJ-M-0001');
    expect(printed[1]).toContain('PROD LOT');
    expect(printed[1]).toContain('WO-SYN-0001');
    expect(sent.filter((each) => each.path === 'report').map((each) => each.body)).toEqual([
      { outcome: 'SUCCEEDED' },
      { outcome: 'SUCCEEDED' },
    ]);
  });

  it('LOT 을 고르면 오른쪽에 라벨 미리보기 자리가 채워진다', async () => {
    const user = userEvent.setup();
    render();

    await loaded();
    expect(screen.getByText(t.preview.awaiting)).toBeTruthy();
    await user.click(checkbox(MATERIAL.lotNo));
    expect(screen.queryByText(t.preview.awaiting)).toBeNull();
    expect(screen.getByText(t.preview.note)).toBeTruthy();
  });

  it('출력 완료에서 한 줄을 골라 다시 찍으려면 사유가 필요하고, 서버 전용 사유는 고를 수 없다', async () => {
    shellPrints();
    const user = userEvent.setup();
    const { sent } = render();

    await loaded();
    await user.click(screen.getByRole('tab', { name: t.tabs.done }));
    await user.click(await screen.findByRole('checkbox', { name: t.table.choose(DONE.lotNo) }));
    expect(screen.queryByRole('button', { name: t.bar.selectAll(1) })).toBeNull();

    await user.click(screen.getByRole('button', { name: t.bar.reprint }));
    const dialog = await screen.findByRole('dialog', { name: t.reasons.title });
    const confirm = within(dialog).getByRole('button', { name: t.bar.reprint });
    expect(confirm).toHaveProperty('disabled', true);
    expect(within(dialog).queryByRole('radio', { name: '재고 조정·실사' })).toBeNull();

    await user.click(await within(dialog).findByRole('radio', { name: '훼손' }));
    await user.click(confirm);

    expect(await screen.findByText(t.result.reprinted)).toBeTruthy();
    expect(issues(sent)).toEqual([
      { lotId: 4, reissueReasonCode: 'DAMAGED', printerName: 'syn-label-printer' },
    ]);
  });

  it('찍는 순간 재고가 0 이면 출력하지 않았다고 알린다', async () => {
    const printed = shellPrints();
    const user = userEvent.setup();
    render({
      pending: [MATERIAL],
      issue: () =>
        jsonResponse(
          {
            errors: [
              {
                scope: 'field',
                field: 'lotId',
                code: 'STATE_LOCKED',
                message: '재고가 없어 출력하지 않았습니다.',
              },
            ],
          },
          { status: 422 },
        ),
    });

    await user.click(await screen.findByRole('checkbox', { name: t.table.choose(MATERIAL.lotNo) }));
    await user.click(screen.getByRole('button', { name: t.bar.print(1) }));

    expect(await screen.findByText(t.result.noStock(1).trim())).toBeTruthy();
    expect(printed).toHaveLength(0);
  });

  it('목록을 띄운 사이 수량이 바뀌었으면 서버가 준 수량으로 찍고 알린다', async () => {
    const printed = shellPrints();
    const user = userEvent.setup();
    render({
      pending: [MATERIAL],
      issue: () =>
        jsonResponse(
          {
            documentIssueLogId: 9100,
            documentTypeCode: 'MATERIAL_LOT_LABEL',
            issueSeq: 1,
            lotNo: MATERIAL.lotNo,
            qty: 470,
          },
          { status: 201 },
        ),
    });

    await user.click(await screen.findByRole('checkbox', { name: t.table.choose(MATERIAL.lotNo) }));
    await user.click(screen.getByRole('button', { name: t.bar.print(1) }));

    expect(
      await screen.findByText(t.result.printed(1) + t.result.changed(MATERIAL.lotNo, '470 EA')),
    ).toBeTruthy();
    expect(printed[0]).toContain('470');
  });

  it('이 창고에서 수량이 바뀐 LOT 이 아닌 번호를 스캔하면 알린다', async () => {
    const user = userEvent.setup();
    const { sent } = render();

    await loaded();
    await user.type(screen.getByRole('textbox', { name: t.search.label }), 'SYN-GR-0001{Enter}');

    expect(await screen.findByText(t.search.notFound)).toBeTruthy();
    const lookups = sent.filter((each) => each.search.get('lotNo') === 'SYN-GR-0001');
    expect(lookups.map((each) => each.search.get('labelState')).sort()).toEqual([
      'DONE',
      'PENDING',
    ]);
  });
});
