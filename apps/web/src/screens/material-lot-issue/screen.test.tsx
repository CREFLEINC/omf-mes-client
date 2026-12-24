import type {
  MaterialLotPair,
  MaterialLotSummary,
  MaterialLotTab,
  MaterialLotTabRow,
} from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { plantToday } from '../../patterns/plant-time';
import { SessionProvider } from '../../patterns/session';
import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { SYNTHETIC_SESSION } from '../../test/session-harness';
import { MaterialLotIssueScreen } from './screen';
import { formatAt } from './types';

const t = messages.materialLotIssue;

const PLANT = {
  plantId: 8401,
  businessUnitId: 8301,
  legalEntityId: 8201,
  plantCode: 'G1',
  plantName: '합성 1공장',
  timezoneCode: 'Asia/Ho_Chi_Minh',
  isActive: true,
};

const UOMS = [
  { uomId: 1, uomCode: 'EA', uomName: '개', decimalScale: 0, isActive: true },
  { uomId: 2, uomCode: 'TON', uomName: '톤', decimalScale: 3, isActive: true },
  { uomId: 3, uomCode: 'BAG', uomName: '봉지', decimalScale: 0, isActive: true },
];

const lot = (lotId: number, over: Partial<MaterialLotSummary> = {}): MaterialLotSummary => ({
  lotId,
  lotNo: `SYN-CAP|1000|261111|SYN-S1|${String(lotId).padStart(4, '0')}`,
  lotQty: 1000,
  labelQty: 1000,
  labelQtyChanged: false,
  package: { uomId: 3, uomCode: 'BAG', uomName: 'BAG', count: 10, qtyPerPackage: 100 },
  supplierLotNo: 'SL-77',
  lifecycleStatusCode: 'WAITING',
  statusCode: 'INSPECTION_PENDING',
  inboundLotId: null,
  inboundLotNo: null,
  lastLabelIssue: { issueSeq: 1, issuedAt: '2026-11-11T01:12:00Z', printOutcome: 'SUCCEEDED' },
  createdChannelCode: 'POP',
  createdAt: '2026-11-11T01:12:00Z',
  ...over,
});

const PAIRS: MaterialLotPair[] = [
  {
    supplier: { supplierId: 8201, code: 'SYN-S1', name: '합성 공급사 가' },
    item: { itemId: 601, code: 'SYN-CAP', name: '합성 캡', baseUomCode: 'EA' },
    unprintedCount: 1,
    creatableCount: 37,
    defaultsStatus: 'OK',
    lotDefaults: { lotQty: 1000, packageUomId: 3, packageUomCode: 'BAG', packageCount: 10 },
    printedCount: 0,
    inspectionRequired: false,
    lastIssuedAt: '2026-11-23T01:00:00Z',
  },
  {
    supplier: { supplierId: 8202, code: 'SYN-S2', name: '합성 공급사 나' },
    item: { itemId: 602, code: 'SYN-RES', name: '합성 레진', baseUomCode: 'TON' },
    unprintedCount: 0,
    creatableCount: 0,
    defaultsStatus: 'NO_DEFAULT',
    lotDefaults: null,
    printedCount: 0,
    inspectionRequired: false,
    lastIssuedAt: null,
  },
];

const row = (
  base: MaterialLotSummary,
  over: Partial<MaterialLotTabRow> = {},
): MaterialLotTabRow => ({
  ...base,
  seq: 1,
  uomCode: 'EA',
  creationModeCode: 'MANUAL',
  purchaseOrderLine: null,
  receivedAt: null,
  voidedAt: null,
  ...over,
});

const CAP_TABS: Record<MaterialLotTab, MaterialLotTabRow[]> = {
  UNPRINTED: [
    row(lot(3, { lastLabelIssue: null, createdChannelCode: 'WEB' }), { seq: 1 }),
    row(
      lot(5, {
        lotNo: 'SYN-CAP|1000|261123|SYN-S1|0001',
        lastLabelIssue: null,
        createdChannelCode: 'WEB',
      }),
      {
        seq: 2,
        creationModeCode: 'AUTO',
        purchaseOrderLine: { purchaseOrderLineId: 93, purchaseOrderNo: 'PO-SYN-0001', lineNo: 1 },
      },
    ),
  ],
  PRINTED: [row(lot(1)), row(lot(2))],
  RECEIVED: [],
  VOIDED: [row(lot(4, { lifecycleStatusCode: 'VOIDED' }), { voidedAt: '2026-11-12T01:00:00Z' })],
};

interface Write {
  method: string;
  path: string;
  headers: Headers;
  body: unknown;
}

const pathOf = (request: Request): string => new URL(request.url).pathname;
const isGet = (request: Request, path: string | RegExp): boolean =>
  request.method === 'GET' &&
  (typeof path === 'string' ? pathOf(request) === path : path.test(pathOf(request)));
const page = <T,>(items: T[]) => ({ items, page: { page: 1, size: 200, total: items.length } });

const OTHER_PLANT = {
  ...PLANT,
  plantId: 8402,
  businessUnitId: 8302,
  plantCode: 'A0',
  plantName: '합성 부품공장',
};

const pairQueries: URLSearchParams[] = [];
const lotQueries: URLSearchParams[] = [];

const PO_LINES = [
  {
    purchaseOrderLineId: 91,
    purchaseOrderNo: 'PO-SYN-0002',
    lineNo: 1,
    orderDate: '2026-11-03',
    expectedReceiptDate: '2026-11-10',
    remainingQty: 300,
    uomId: 1,
    supplierId: 8201,
    itemId: 601,
  },
  {
    purchaseOrderLineId: 92,
    purchaseOrderNo: 'PO-SYN-0001',
    lineNo: 2,
    orderDate: '2026-11-01',
    expectedReceiptDate: '2026-11-20',
    remainingQty: 200,
    uomId: 1,
    supplierId: 8201,
    itemId: 601,
  },
  {
    purchaseOrderLineId: 93,
    purchaseOrderNo: 'PO-SYN-0001',
    lineNo: 1,
    orderDate: '2026-11-01',
    expectedReceiptDate: null,
    remainingQty: 1000,
    uomId: 1,
    supplierId: 8201,
    itemId: 601,
  },
  {
    purchaseOrderLineId: 94,
    purchaseOrderNo: 'PO-SYN-0003',
    lineNo: 1,
    orderDate: '2026-11-02',
    expectedReceiptDate: '2026-11-05',
    remainingQty: 5,
    uomId: 3,
    supplierId: 8201,
    itemId: 601,
  },
];

const poLineQueries: URLSearchParams[] = [];

const setup = (
  options: {
    voidFails?: number[];
    plants?: (typeof PLANT)[];
    uoms?: readonly (typeof UOMS)[number][];
    generation?: 'OK' | 'NO_DEFAULT' | 'NO_OPEN_PO' | 'NO_CONVERSION';
    noUnprinted?: boolean;
    unprintedFailed?: boolean;
    lotsGate?: Promise<void>;
    reviseFail?: { status: number; code: string };
  } = {},
) => {
  const writes: Write[] = [];
  pairQueries.length = 0;
  lotQueries.length = 0;
  poLineQueries.length = 0;
  const fetch = createStubFetch([
    {
      match: (r) => isGet(r, '/mdm/plants'),
      respond: () => jsonResponse(page(options.plants ?? [PLANT])),
    },
    {
      match: (r) => isGet(r, '/logistics/material-lot-pairs'),
      respond: (r) => {
        const query = new URL(r.url).searchParams;
        pairQueries.push(query);
        const q = (query.get('q') ?? '').toLocaleLowerCase('ko-KR');
        const items = PAIRS.filter(
          (pair) =>
            q === '' ||
            [pair.supplier.code, pair.supplier.name, pair.item.code, pair.item.name].some((v) =>
              v.toLocaleLowerCase('ko-KR').includes(q),
            ),
        );
        return jsonResponse({
          items,
          page: {
            page: Number(query.get('page') ?? 1),
            size: Number(query.get('size') ?? 50),
            total: items.length,
          },
          summary: { unprintedCount: 1 },
        });
      },
    },
    {
      match: (r) => isGet(r, '/logistics/material-lots'),
      respond: async (r) => {
        const query = new URL(r.url).searchParams;
        lotQueries.push(query);
        if (options.lotsGate !== undefined) await options.lotsGate;
        const tab = (query.get('tab') ?? 'UNPRINTED') as MaterialLotTab;
        const isCap = query.get('itemId') === '601';
        const capRows =
          tab === 'UNPRINTED' && options.unprintedFailed === true
            ? CAP_TABS.UNPRINTED.map((each) =>
                each.lotId === 3
                  ? {
                      ...each,
                      lastLabelIssue: {
                        issueSeq: 1,
                        issuedAt: '2026-11-11T01:12:00Z',
                        printOutcome: 'FAILED' as const,
                      },
                    }
                  : each,
              )
            : CAP_TABS[tab];
        const rows = isCap && !(tab === 'UNPRINTED' && options.noUnprinted === true) ? capRows : [];
        const creatable = isCap && options.generation !== 'NO_DEFAULT' ? 36 : 0;
        return jsonResponse({
          items: rows,
          page: {
            page: Number(query.get('page') ?? 1),
            size: Number(query.get('size') ?? 10),
            total: rows.length + (tab === 'UNPRINTED' ? creatable : 0),
          },
          generation:
            tab === 'UNPRINTED'
              ? {
                  status: options.generation ?? (isCap ? 'OK' : 'NO_DEFAULT'),
                  createdNow: 1,
                  creatableRemaining: creatable,
                }
              : null,
        });
      },
    },
    {
      match: (r) => isGet(r, '/mdm/uoms'),
      respond: () => jsonResponse({ items: options.uoms ?? UOMS }),
    },
    {
      match: (r) => isGet(r, /^\/mdm\/items\/\d+$/),
      respond: (r) => {
        const itemId = Number(pathOf(r).split('/').at(-1));
        return jsonResponse({
          item: {
            itemId,
            baseUomId: itemId === 601 ? 1 : 2,
            defaultLotStorageUomId: itemId === 601 ? 3 : 2,
            ...(itemId === 601
              ? { defaultProductionLotSize: 10, defaultPackageUomId: 3, defaultPackageCount: 10 }
              : {}),
          },
        });
      },
    },
    {
      match: (r) => isGet(r, /^\/mdm\/items\/\d+\/uom-conversions$/),
      respond: (r) =>
        jsonResponse({
          items: pathOf(r).includes('/601/')
            ? [
                {
                  itemUomConversionId: 1,
                  itemId: 601,
                  fromUomId: 3,
                  toUomId: 1,
                  conversionRate: 100,
                  effectiveFrom: '2026-01-01',
                  effectiveTo: null,
                },
              ]
            : [],
        }),
    },
    {
      match: (r) => isGet(r, '/logistics/purchase-order-lines'),
      respond: (r) => {
        const query = new URL(r.url).searchParams;
        poLineQueries.push(query);
        return jsonResponse(
          page(
            PO_LINES.filter(
              (line) =>
                String(line.supplierId) === query.get('supplierId') &&
                String(line.itemId) === query.get('itemId'),
            ),
          ),
        );
      },
    },
    {
      match: (r) => r.method !== 'GET',
      respond: async (r) => {
        const text = await r.clone().text();
        const body: unknown = text === '' ? null : JSON.parse(text);
        writes.push({ method: r.method, path: pathOf(r), headers: r.headers, body });
        if (pathOf(r).endsWith(':divide')) {
          if (options.reviseFail !== undefined) {
            return jsonResponse(
              {
                errors: [
                  {
                    scope: 'screen',
                    code: options.reviseFail.code,
                    message: options.reviseFail.code,
                  },
                ],
              },
              { status: options.reviseFail.status },
            );
          }
          const unit = (body as { lotQty: number }).lotQty;
          const full = Math.floor(1000 / unit);
          const rest = 1000 - full * unit;
          const qtys = [...Array.from({ length: full }, () => unit), ...(rest > 0 ? [rest] : [])];
          return jsonResponse({
            items: qtys.map((qty, index) =>
              row(
                lot(index === 0 ? 5 : 90 + index, {
                  lotNo: `SYN-CAP|${String(qty)}|261123|SYN-S1|${String(index + 2).padStart(4, '0')}`,
                  lotQty: qty,
                }),
              ),
            ),
          });
        }
        if (pathOf(r).endsWith(':revise')) {
          if (options.reviseFail !== undefined) {
            return jsonResponse(
              {
                errors: [
                  {
                    scope: 'screen',
                    code: options.reviseFail.code,
                    message: options.reviseFail.code,
                  },
                ],
              },
              { status: options.reviseFail.status },
            );
          }
          const revised = body as { qty: number };
          return jsonResponse(
            row(
              lot(5, {
                lotNo: `SYN-CAP|${String(revised.qty)}|261123|SYN-S1|0002`,
                lotQty: revised.qty,
              }),
            ),
          );
        }
        if (pathOf(r) === '/trace/lots:void') {
          const lotIds = (body as { lotIds: number[] }).lotIds;
          return jsonResponse({
            items: lotIds.map((lotId) => ({
              lotId,
              lotNo: lot(lotId).lotNo,
              voided: !(options.voidFails ?? []).includes(lotId),
              errorCode: (options.voidFails ?? []).includes(lotId) ? 'STATE_LOCKED' : null,
            })),
          });
        }
        return jsonResponse({ batchId: 5, lots: [lot(11), lot(12), lot(13)] }, { status: 201 });
      },
    },
  ]);
  renderWithProviders(
    <SessionProvider>
      <MaterialLotIssueScreen />
    </SessionProvider>,
    {
      fetch,
      route: '/logistics/material-lot-issue',
      session: { ...SYNTHETIC_SESSION, scopes: [{ businessUnitId: 8301 }] },
    },
  );
  return { user: userEvent.setup(), writes };
};

const listTable = async () => within(await screen.findByRole('table', { name: t.list.label }));
const rowOf = async (code: string) => {
  const cell = (await listTable()).getByText(code);
  const found = cell.closest('tr');
  if (found === null) throw new Error(`${code} 줄이 없다`);
  return found;
};
const tp = t.precreate;
const openDetail = async (user: ReturnType<typeof userEvent.setup>, code: string) => {
  await user.click(await rowOf(code));
  const pane = await screen.findByRole('region', { name: t.detail.label });
  await waitFor(() =>
    expect(within(pane).getByRole('group', { name: t.detail.label })).toHaveTextContent(code),
  );
  return within(pane);
};
const lotTable = async (pane: ReturnType<typeof within>, tab: MaterialLotTab) =>
  within(await pane.findByRole('table', { name: tp.tabs[tab] }));

describe('W-01-14 자재 관리 LOT 발행 — 목록(피처 014 · 서버 쪽)', () => {
  it('가정-W0114 FR-010 공급사·품목 목록은 material-lot-pairs 로 받고 기본 정보 · 미출력 · 생성 예정을 보이며 라벨 단추가 없다', async () => {
    setup();

    const cap = within(await rowOf('SYN-CAP'));
    const cells = cap.getAllByRole('cell').map((cell) => cell.textContent);
    expect(cells[0]).toBe('SYN-S1');
    expect(cells[1]).toBe('합성 공급사 가');
    expect(cells[2]).toBe('SYN-CAP');
    expect(cells[3]).toBe('합성 캡');
    expect(cells[5]).toBe('EA');
    expect(cells[6]).toBe('1,000');
    expect(cells[7]).toBe('10 BAG');
    expect(cells[8]).toBe('1');
    expect(cells[9]).toBe('37');
    expect(cells[10]).toBe(formatAt('2026-11-23T01:00:00Z'));
    expect(
      screen.getByRole('columnheader', { name: t.list.columns.lastIssued }),
    ).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: tp.columns.creatable })).toBeInTheDocument();
    for (const name of [
      t.list.columns.supplierCode,
      t.list.columns.supplierName,
      t.list.columns.lotSize,
      t.list.columns.packageQty,
    ]) {
      expect(screen.getByRole('columnheader', { name })).toBeInTheDocument();
    }

    const resin = within(await rowOf('SYN-RES'));
    expect(resin.getByText(tp.noDefault)).toBeInTheDocument();
    expect(resin.getAllByRole('cell').at(-1)?.textContent).toBe('—');

    expect(Object.fromEntries(pairQueries[0] ?? [])).toMatchObject({ plantId: '8401', page: '1' });
    expect(document.body.textContent).not.toMatch(/[MPW]-0\d-\d\d/u);
    expect(screen.queryByRole('button', { name: /라벨|인쇄/ })).not.toBeInTheDocument();
  });

  it('조건은 공장 · 공급사 · 품목 — 「대기 있는 것만」은 없고, 품목 찾기는 [조회]를 눌러야 서버 q 로', async () => {
    const { user } = setup();
    await listTable();

    const bar = within(screen.getByRole('region', { name: t.filters.label }));
    expect(bar.getByRole('combobox', { name: t.filters.supplier })).toBeVisible();
    expect(bar.queryByRole('checkbox', { name: t.filters.waitingOnly })).toBeNull();
    await user.type(bar.getByRole('searchbox', { name: t.filters.item }), '레진');
    expect(pairQueries.some((query) => query.get('q') === '레진')).toBe(false);

    await user.click(bar.getByRole('button', { name: messages.common.search }));
    await waitFor(() => expect(pairQueries.at(-1)?.get('q')).toBe('레진'));
    await waitFor(() => expect(screen.queryByText('SYN-CAP')).not.toBeInTheDocument());
  });

  it('G2 L21 공장은 사용자 데이터 범위의 공장으로 열린다(코드가 앞선 범위 밖 공장이 아님)', async () => {
    setup({ plants: [OTHER_PLANT, PLANT] });

    await listTable();
    expect(pairQueries.map((query) => query.get('plantId'))).toEqual(['8401']);
    expect(screen.queryByRole('combobox', { name: t.filters.plant })).toBeNull();
  });
});

describe('W-01-14 상세 — 탭 넷(피처 014 Q17)', () => {
  it('US1-8 미출력 LOT 폐기 — 고른 LOT 를 :void 로 보내고 건별 실패는 「N개 폐기 · 실패 N」으로 묶는다', async () => {
    const { user, writes } = setup({ voidFails: [5] });
    const pane = await openDetail(user, 'SYN-CAP');
    const table = await lotTable(pane, 'UNPRINTED');

    await user.click(table.getByRole('checkbox', { name: t.detail.pick(lot(3).lotNo) }));
    await user.click(
      table.getByRole('checkbox', { name: t.detail.pick('SYN-CAP|1000|261123|SYN-S1|0001') }),
    );
    await user.click(pane.getByRole('button', { name: t.detail.void(2) }));

    const confirm = within(await screen.findByRole('dialog', { name: t.void.title }));
    await user.click(confirm.getByRole('button', { name: t.void.confirm(2) }));

    await waitFor(() =>
      expect(writes.filter((w) => w.path === '/trace/lots:void')).toHaveLength(1),
    );
    expect(writes.find((w) => w.path === '/trace/lots:void')?.body).toEqual({ lotIds: [3, 5] });
    expect(await screen.findByText(t.toast.voidedPartly(1, 1))).toBeInTheDocument();
  });
});

describe('W-01-14 발행 창(수동)', () => {
  const openIssue = async (user: ReturnType<typeof userEvent.setup>, code: string) => {
    const pane = await openDetail(user, code);
    await user.click(pane.getByRole('button', { name: t.detail.issue }));
    return within(await screen.findByRole('dialog', { name: t.dialog.title }));
  };

  it('US1-8 발행 창은 품목 기본값으로 채우고(바꿀 수 있음) POP 과 같은 본문으로 발행한다', async () => {
    const { user, writes } = setup();
    const dialog = await openIssue(user, 'SYN-CAP');

    expect(await dialog.findByText(t.dialog.source.item)).toBeInTheDocument();
    expect(dialog.getByLabelText(t.dialog.packageCount)).toHaveValue('10');
    expect(dialog.getByLabelText(t.dialog.lotQty)).toHaveValue('1000');

    await user.type(dialog.getByLabelText(t.dialog.supplierLotNo), 'SL-77');
    await user.type(dialog.getByLabelText(t.dialog.lotCount), '3');
    await user.click(dialog.getByRole('button', { name: t.dialog.submit(3) }));

    await waitFor(() =>
      expect(writes.filter((w) => w.path === '/logistics/material-lot-batches')).toHaveLength(1),
    );
    const sent = writes.find((w) => w.path === '/logistics/material-lot-batches');
    expect(sent?.headers.get('X-Worker-No')).toBeNull();
    expect(sent?.body).toEqual({
      plantId: 8401,
      supplierId: 8201,
      itemId: 601,
      lotQty: 1000,
      package: { uomId: 3, count: 10, qtyPerPackage: 100 },
      supplierLotNo: 'SL-77',
      lotCount: 3,
      businessDate: plantToday(),
      occurredAt: expect.any(String) as string,
    });
    expect(await screen.findByText(t.toast.issued(3))).toBeInTheDocument();
  });
});

describe('W-01-14 [수정](피처 014 FR-016 · FR-017)', () => {
  const openRevise = async (user: ReturnType<typeof userEvent.setup>) => {
    const pane = await openDetail(user, 'SYN-CAP');
    const table = await lotTable(pane, 'UNPRINTED');
    await user.click(
      table.getByRole('button', {
        name: tp.revise.actionName('SYN-CAP|1000|261123|SYN-S1|0001'),
      }),
    );
    return within(await screen.findByRole('dialog', { name: tp.revise.title }));
  };

  it('US3-1 패키징 수를 8 로 고치면 재고 수량이 800 을 따르고, 저장하면 :revise 로(사번 없이) 보내 번호를 새로 받는다', async () => {
    const { user, writes } = setup();
    const dialog = await openRevise(user);

    const count = dialog.getByLabelText(tp.revise.packageCount);
    await user.clear(count);
    await user.type(count, '8');
    expect(dialog.getByLabelText(tp.revise.qty)).toHaveValue('800');
    expect(dialog.getByText(tp.revise.renumber)).toBeInTheDocument();
    await user.click(dialog.getByRole('button', { name: tp.revise.save }));

    await waitFor(() => expect(writes.filter((w) => w.path.endsWith(':revise'))).toHaveLength(1));
    const sent = writes.find((w) => w.path.endsWith(':revise'));
    expect(sent?.path).toBe('/logistics/material-lots/5:revise');
    expect(sent?.body).toEqual({ qty: 800, package: { uomId: 3, count: 8, qtyPerPackage: 100 } });
    expect(sent?.headers.get('X-Worker-No')).toBeNull();
    expect(sent?.headers.get('Idempotency-Key')).not.toBeNull();
    expect(
      await screen.findByText(tp.revise.saved('SYN-CAP|800|261123|SYN-S1|0002')),
    ).toBeInTheDocument();
  });

  it('[나누기] 300 을 넣으면 「300 EA × 3개 · 100 EA × 1개」, 누르면 :divide 로(사번 없이) 보내 4개로 나눈다', async () => {
    const { user, writes } = setup();
    const dialog = await openRevise(user);

    await user.click(
      within(dialog.getByRole('group', { name: tp.revise.modes.label })).getByRole('button', {
        name: tp.revise.modes.divide,
      }),
    );
    expect(
      dialog
        .getAllByRole('button', { name: tp.revise.divide.saveIdle })
        .find((button) => !button.hasAttribute('aria-pressed')),
    ).toBeDisabled();
    await user.type(dialog.getByLabelText(tp.revise.divide.unit, { exact: false }), '300');
    expect(dialog.getByText(tp.revise.divide.pieces('300 EA', 3))).toBeInTheDocument();
    expect(dialog.getByText(tp.revise.divide.pieces('100 EA', 1))).toBeInTheDocument();
    expect(dialog.getByText(tp.revise.divide.sum(4, '1,000 EA'))).toBeInTheDocument();
    await user.click(dialog.getByRole('button', { name: tp.revise.divide.save(4) }));

    await waitFor(() => expect(writes.filter((w) => w.path.endsWith(':divide'))).toHaveLength(1));
    const sent = writes.find((w) => w.path.endsWith(':divide'));
    expect(sent?.path).toBe('/logistics/material-lots/5:divide');
    expect(sent?.body).toEqual({ lotQty: 300 });
    expect(sent?.headers.get('X-Worker-No')).toBeNull();
    expect(sent?.headers.get('Idempotency-Key')).not.toBeNull();
    expect(await screen.findByText(tp.revise.divide.saved(4))).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: tp.revise.title })).toBeNull();
  });
});
