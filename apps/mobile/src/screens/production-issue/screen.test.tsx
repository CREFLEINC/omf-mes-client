import { messages } from '@omf-mes/i18n';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, type ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { scanLikeDevice } from '../../test/scanner-keys';
import { resultTitle } from '../../test/result-title';
import { runBackStep } from '../../patterns/back-step';
import { useWorkerSession } from '../../patterns/worker-session';
import type { PickingLine, PickingOrder, Preview, WholeLotItem } from './model';
import { CHOSEN_WAREHOUSE_KEY } from './queries';
import { ProductionIssueScreen } from './screen';

const t = messages.productionIssue;
const store = vi.hoisted(() => new Map<string, string>());
const tone = vi.hoisted(() => ({ played: 0 }));
const token = vi.hoisted(() => ({ value: null as string | null }));

vi.mock('../../patterns/local-store', () => ({
  readLocal: (key: string) => Promise.resolve(store.get(key) ?? null),
  writeLocal: (key: string, value: string) => {
    store.set(key, value);
    return Promise.resolve();
  },
  removeLocal: (key: string) => {
    store.delete(key);
    return Promise.resolve();
  },
}));

vi.mock('../../patterns/error-tone', () => ({
  playErrorTone: () => {
    tone.played += 1;
  },
}));

vi.mock('../../patterns/device-token', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../patterns/device-token')>();
  return { ...original, currentDeviceToken: () => token.value ?? original.currentDeviceToken() };
});

const tokenFor = (terminalId: number): string =>
  `x.${btoa(JSON.stringify({ sub: String(terminalId) })).replaceAll('=', '')}.y`;

const WAREHOUSES = [
  {
    warehouseId: 31,
    warehouseCode: 'P1',
    warehouseName: '1라인 생산창고',
    warehouseTypeCode: 'PRODUCTION',
  },
  {
    warehouseId: 32,
    warehouseCode: 'P2',
    warehouseName: '2라인 생산창고',
    warehouseTypeCode: 'PRODUCTION',
  },
  {
    warehouseId: 11,
    warehouseCode: 'W1',
    warehouseName: '자재창고',
    warehouseTypeCode: 'MATERIAL',
  },
].map((each) => ({ ...each, plantId: 1, businessUnitId: 1, isActive: true }));

const order = (overrides: Partial<PickingOrder> = {}): PickingOrder => ({
  pickingOrderId: 45,
  pickingOrderNo: 'PK-45',
  pickingTypeCode: 'MATERIAL',
  sourceDocumentTypeCode: 'MATERIAL_ISSUE_REQUEST',
  sourceDocumentId: 88,
  warehouseId: 31,
  statusCode: 'REGISTERED',
  wholeLot: true,
  warehouseName: '1라인 생산창고',
  workOrderNo: 'WO-31',
  issueWorkDate: '2026-12-02',
  itemCount: 2,
  pickedLotCount: 0,
  waitingLotCount: 0,
  stockAvailable: true,
  toWarehouse: null,
  leadItem: null,
  requestedQty: null,
  uomCode: null,
  plannedStartAt: '2026-12-02T06:00:00+07:00',
  planDate: '2026-12-02',
  plannedShift: {
    shiftId: 1,
    shiftCode: 'S01',
    shiftName: 'DAY',
    startTime: '06:00:00',
    endTime: '18:00:00',
  },
  productionLine: {
    productionLineId: 11,
    lineCode: 'INJ-01',
    lineName: '사출 1호기',
    nameVi: 'Máy số 1',
  },
  workOrderItem: {
    itemId: 500,
    itemCode: 'AD9001-00041',
    itemName: 'CASE LOWER ASSY',
    nameVi: null,
  },
  issueRequestNo: null,
  requestedAt: null,
  requiredAt: null,
  ...overrides,
});

const baseLine = (overrides: Partial<PickingLine>): PickingLine => ({
  pickedLots: [],
  lotRemainingQty: 0,
  pickingLineId: 1,
  pickingOrderId: 45,
  lineNo: 1,
  itemId: 10,
  lotId: 101,
  locationId: 1,
  plannedQty: 100,
  pickedQty: 0,
  uomId: 1,
  statusCode: 'REGISTERED',
  itemCode: 'RM-1020',
  itemName: '커버 플레이트',
  lotNo: 'ML-A',
  locationCode: 'L1-03',
  pickSequenceRank: 1,
  recommended: true,
  ...overrides,
});

const PAD = { itemId: 20, itemCode: 'RM-2210', itemName: '실리콘 패드' };
const startLines = (): PickingLine[] => [
  baseLine({}),
  baseLine({
    pickingLineId: 2,
    lineNo: 2,
    lotId: 102,
    lotNo: 'ML-B',
    locationCode: 'L2-01',
    pickSequenceRank: 2,
  }),
  baseLine({
    pickingLineId: 3,
    lineNo: 3,
    ...PAD,
    lotId: 201,
    lotNo: 'SP-1',
    locationCode: 'L1-07',
    plannedQty: 40,
  }),
  baseLine({
    pickingLineId: 4,
    lineNo: 4,
    ...PAD,
    lotId: 202,
    lotNo: 'SP-2',
    locationCode: 'L1-07',
    plannedQty: 40,
    pickSequenceRank: 2,
  }),
];

const OUTSIDE: Record<string, { itemId: number; lotId: number; qty: number; location: string }> = {
  'ML-C': { itemId: 10, lotId: 103, qty: 80, location: 'L1-05' },
};

const REQUESTED: Record<number, number> = { 10: 150, 20: 60 };

const itemsOf = (lines: PickingLine[]): WholeLotItem[] => {
  const started = lines.some((each) => each.pickedQty > 0);
  return [10, 20].map((itemId) => {
    const mine = lines.filter((each) => each.itemId === itemId);
    const picked = mine.reduce((sum, each) => sum + each.pickedQty, 0);
    const recommended = mine
      .filter((each) => each.recommended !== false)
      .reduce((sum, each) => sum + each.plannedQty, 0);
    const requested = REQUESTED[itemId] ?? 0;
    const planned = started ? picked : recommended;
    return {
      itemId,
      itemCode: itemId === 10 ? 'RM-1020' : 'RM-2210',
      itemName: itemId === 10 ? '커버 플레이트' : '실리콘 패드',
      uomCode: 'EA',
      requestedQty: requested,
      pickedQty: picked,
      remainingQty: requested - picked,
      plannedIssueQty: planned,
      excessQty: Math.max(0, planned - requested),
      fullyPicked: requested - picked <= 0,
      noLotLeft: false,
      locations:
        requested - picked <= 0
          ? []
          : mine
              .filter((each) => each.recommended !== false && each.pickedQty === 0)
              .map((each) => ({
                locationId: each.locationId,
                locationCode: each.locationCode ?? '',
                locationAlias: null,
                qty: each.plannedQty,
              })),
    };
  });
};

const previewLot = (each: PickingLine, qty: number) => ({
  lotId: each.lotId,
  lotNo: each.lotNo ?? '',
  itemId: each.itemId,
  itemCode: each.itemCode ?? '',
  itemName: each.itemName ?? '',
  locationId: each.locationId,
  locationCode: each.locationCode ?? '',
  qty,
  uomCode: 'EA',
  recommended: each.recommended !== false,
});

const defaultPreview = (lines: PickingLine[], tokenValue = 't1'): Preview => {
  const items = itemsOf(lines);
  const started = lines.some((each) => each.pickedQty > 0);
  const out = started
    ? lines.filter((each) => each.pickedQty > 0).map((each) => previewLot(each, each.pickedQty))
    : lines.map((each) => previewLot(each, each.plannedQty));
  return {
    mode: started ? 'PICKED' : 'UNPICKED',
    token: tokenValue,
    lots: out,
    items: items.map((each) => ({
      itemId: each.itemId,
      requestedQty: each.requestedQty,
      issueQty: each.plannedIssueQty,
      excessQty: each.excessQty,
      shortageQty: 0,
    })),
    blockers: started
      ? items
          .filter((each) => !each.fullyPicked)
          .map((each) => ({
            code: 'PICKING_INCOMPLETE' as const,
            itemId: each.itemId,
            remainingQty: each.remainingQty,
          }))
      : [],
  };
};

const ISSUE = {
  goodsIssueId: 500,
  goodsIssueNo: 'GI-20261225-0001',
  sourceDocumentTypeCode: 'PICKING_ORDER',
  sourceDocumentId: 45,
  issuedAt: '2026-12-25T02:00:00Z',
  statusCode: 'POSTED',
  destinationWarehouse: null,
  leadItem: { itemId: 10, itemCode: 'RM-1020', itemName: '커버 플레이트' },
  itemCount: 2,
  lotCount: 3,
  workOrderNo: 'WO-31',
  bundled: false,
};

interface Sent {
  path: string;
  headers: Headers;
  body: Record<string, unknown>;
}

const SignedIn = ({ children }: { children: ReactNode }) => {
  const { worker, signIn } = useWorkerSession();
  useEffect(() => {
    if (worker === null) signIn({ workerNo: '900028', workerName: '합성 작업자' });
  }, [signIn, worker]);
  return worker === null ? null : children;
};

const conflict = (body: unknown, status = 409) => jsonResponse(body, { status });

interface MountOptions {
  orders?: PickingOrder[];
  lines?: PickingLine[];
  terminal?: { warehouseId: number | null; warehouseName: string | null };
  pickReject?: (lotNo: string) => Response | undefined;
  unpickReject?: () => Response | undefined;
  releaseReject?: () => Response | undefined;
  preview?: (lines: PickingLine[], calls: number) => Response | undefined;
  complete?: (body: Record<string, unknown>, calls: number) => Response | undefined;
}

const lost = (): never => {
  throw new TypeError('Failed to fetch');
};
const broken = () => jsonResponse({ message: 'x' }, { status: 503 });
const refused = () => jsonResponse({ message: 'x' }, { status: 400 });

const mount = (options: MountOptions = {}) => {
  const lines = options.lines ?? startLines();
  const sent: Sent[] = [];
  const listQueries: URLSearchParams[] = [];
  const issueQueries: URLSearchParams[] = [];
  const detailReads: string[] = [];
  let previewCalls = 0;
  let completeCalls = 0;
  const pathIs = (path: string) => (request: Request) => new URL(request.url).pathname === path;
  const detail = () => ({
    pickingOrder: order(),
    lines: lines.map((each) => ({ ...each })),
    items: itemsOf(lines),
  });
  const record = async (request: Request) => {
    const body = (await request.clone().json()) as Record<string, unknown>;
    sent.push({ path: new URL(request.url).pathname, headers: request.headers, body });
    return body;
  };

  if (options.terminal !== undefined) token.value = tokenFor(77);

  const fetch = createStubFetch([
    {
      match: pathIs('/mdm/terminals/77'),
      respond: () => jsonResponse({ terminalId: 77, ...options.terminal }),
    },
    {
      match: pathIs('/mdm/code-values'),
      respond: (request) =>
        jsonResponse({
          items:
            new URL(request.url).searchParams.get('codeGroupCode') === 'LOT_HOLD_REASON'
              ? [
                  {
                    codeValueId: 1,
                    code: 'FOREIGN_MATTER_SUSPECTED',
                    codeName: '이물 의심',
                    displayOrder: 1,
                    isActive: true,
                  },
                ]
              : [],
          page: { page: 1, size: 100, total: 1 },
        }),
    },
    {
      match: pathIs('/mdm/warehouses'),
      respond: () =>
        jsonResponse({ items: WAREHOUSES, page: { page: 1, size: 200, total: WAREHOUSES.length } }),
    },
    {
      match: pathIs('/logistics/picking-orders'),
      respond: (request) => {
        const query = new URL(request.url).searchParams;
        listQueries.push(query);
        const items = (options.orders ?? [order()]).filter(
          (each) =>
            !query.has('warehouseId') || String(each.warehouseId) === query.get('warehouseId'),
        );
        return jsonResponse({ items, page: { page: 1, size: 100, total: items.length } });
      },
    },
    {
      match: pathIs('/logistics/picking-orders/45'),
      respond: (request) => {
        detailReads.push(request.url);
        return jsonResponse(detail());
      },
    },
    {
      match: pathIs('/logistics/picking-orders/45:pick-lot'),
      respond: async (request) => {
        const body = await record(request);
        const lotNo = String(body.lotNo);
        const rejected = options.pickReject?.(lotNo);
        if (rejected !== undefined) return rejected;
        const already = lines.find((each) => each.lotNo === lotNo && each.pickedQty > 0);
        if (already !== undefined) return jsonResponse({ ...detail(), alreadyPicked: true });
        const known = lines.find((each) => each.lotNo === lotNo);
        const outside = OUTSIDE[lotNo];
        const itemId = known?.itemId ?? outside?.itemId;
        const item = itemsOf(lines).find((each) => each.itemId === itemId);
        if (item === undefined) {
          return conflict({ conflictCause: 'user', code: 'ITEM_NOT_REQUIRED', message: 'x' });
        }
        if (item.remainingQty <= 0) {
          return conflict({ conflictCause: 'user', code: 'NO_REMAINING_NEED', message: 'x' });
        }
        if (known !== undefined) {
          known.pickedQty = known.plannedQty;
        } else if (outside !== undefined) {
          lines.push(
            baseLine({
              pickingLineId: 90 + lines.length,
              lineNo: lines.length + 1,
              lotId: outside.lotId,
              lotNo,
              locationCode: outside.location,
              plannedQty: outside.qty,
              pickedQty: outside.qty,
              recommended: false,
              pickSequenceRank: null,
            }),
          );
        }
        return jsonResponse({ ...detail(), alreadyPicked: false });
      },
    },
    {
      match: pathIs('/logistics/picking-orders/45:unpick-lot'),
      respond: async (request) => {
        const body = await record(request);
        const rejected = options.unpickReject?.();
        if (rejected !== undefined) return rejected;
        for (let index = lines.length - 1; index >= 0; index -= 1) {
          const each = lines[index]!;
          if (each.lotId !== body.lotId) continue;
          if (each.recommended === false) lines.splice(index, 1);
          else each.pickedQty = 0;
        }
        return jsonResponse(detail());
      },
    },
    {
      match: pathIs('/inventory/balances'),
      respond: () =>
        jsonResponse({
          items: [],
          page: { page: 1, size: 1, total: 1 },
          summary: { availableQty: 120 },
        }),
    },
    {
      match: pathIs('/inventory/stock-shortages'),
      respond: async (request) => {
        const body = await record(request);
        for (const each of lines)
          if (each.itemId === body.itemId && each.locationId === body.locationId)
            each.recommended = false;
        return jsonResponse(
          { stockShortageId: 1, lots: [{ lotId: 101, lotNo: 'ML-A', qty: 120 }] },
          { status: 201 },
        );
      },
    },
    {
      match: pathIs('/inventory/stock-shortages:cancel'),
      respond: async (request) => {
        const body = await record(request);
        return (
          options.releaseReject?.() ??
          jsonResponse({ lotId: body.lotId, locationId: body.locationId, releasedQty: 100 })
        );
      },
    },
    {
      match: pathIs('/trace/lots'),
      respond: (request) => {
        const lotNo = new URL(request.url).searchParams.get('lotNo');
        return jsonResponse({
          items: lines
            .filter((each) => each.lotNo === lotNo)
            .map(({ lotId, itemId }) => ({ lotId, lotNo, itemId })),
          page: { page: 1, size: 100, total: 1 },
        });
      },
    },
    {
      match: pathIs('/logistics/picking-orders/45/completion-preview'),
      respond: () => {
        previewCalls += 1;
        return options.preview?.(lines, previewCalls) ?? jsonResponse(defaultPreview(lines));
      },
    },
    {
      match: pathIs('/logistics/picking-orders/45:complete'),
      respond: async (request) => {
        const body = await record(request);
        completeCalls += 1;
        return (
          options.complete?.(body, completeCalls) ??
          jsonResponse({
            pickingOrder: { ...detail(), completion: null },
            goodsIssueId: 1,
            goodsIssueNo: 'GI-2612-0112',
          })
        );
      },
    },
    {
      match: pathIs('/logistics/goods-issues'),
      respond: (request) => {
        issueQueries.push(new URL(request.url).searchParams);
        return jsonResponse({ items: [ISSUE], page: { page: 1, size: 200, total: 1 } });
      },
    },
    {
      match: pathIs('/logistics/goods-issues/500/lines'),
      respond: () =>
        jsonResponse({
          items: [{ goodsIssueLineId: 1, itemId: 10, lotId: 101, issueQty: 100, uomId: 1 }],
          page: { page: 1, size: 200, total: 1 },
        }),
    },
    {
      match: pathIs('/logistics/goods-issues/500:cancel'),
      respond: async (request) => {
        await record(request);
        return jsonResponse({
          goodsIssueId: 500,
          goodsIssueNo: ISSUE.goodsIssueNo,
          statusCode: 'CANCELLED',
          cancelledAt: '2026-12-25T03:00:00Z',
          pickingOrderId: 45,
          pickingOrderStatusCode: 'REGISTERED',
          repickable: true,
        });
      },
    },
  ]);

  renderWithProviders(
    <MemoryRouter>
      <SignedIn>
        <ProductionIssueScreen />
      </SignedIn>
    </MemoryRouter>,
    { fetch },
  );

  return { sent, listQueries, issueQueries, detailReads, lines };
};

type User = ReturnType<typeof userEvent.setup>;

const openOrder = async (user: User) => {
  await user.click(await screen.findByRole('button', { name: /PK-45/ }));
  await screen.findByRole('table', { name: t.order.summary.heading });
};

const scan = async (user: User, value: string) => {
  const field = screen.getByLabelText(t.order.scan);
  await user.clear(field);
  await user.type(field, `${value}{Enter}`);
};

const summaryRow = (itemCode: string) => {
  const row = screen.getByRole('row', { name: itemCode });
  const cells = within(row)
    .getAllByRole('cell')
    .map((each) => each.textContent?.replace('chevron_right', ''));
  return [...cells.slice(1), within(row).queryByRole('img')?.getAttribute('aria-label') ?? ''];
};

const lotLine = (lotNo: string) =>
  screen.getByRole('button', { name: t.order.lotSheet.open(lotNo) }).closest('tr');

const guidedPlaces = (itemCode: string) => summaryRow(itemCode)[1];

const orderTr = async (orderNo: RegExp) =>
  (await screen.findByRole('button', { name: orderNo })).closest('tr') as HTMLElement;

const orderRow = async (orderNo: RegExp) =>
  within(await orderTr(orderNo))
    .getAllByRole('cell')
    .map((each) => each.textContent);

const setOnline = (value: boolean): void => {
  Object.defineProperty(globalThis.navigator, 'onLine', { value, configurable: true });
};

beforeEach(() => {
  store.clear();
  tone.played = 0;
  token.value = null;
  setOnline(true);
});

afterEach(() => {
  setOnline(true);
  vi.useRealTimers();
});

const START = Date.parse('2026-12-31T01:00:00Z');

const hoursLater = (hours: number): void => {
  vi.setSystemTime(START + hours * 3_600_000);
};

const written = ({ path, headers, body }: Sent) => ({
  path,
  key: headers.get('Idempotency-Key'),
  body,
});

const expectFresh = (next: Sent, before: Sent): void => {
  expect(next.path).toBe(before.path);
  expect(next.headers.get('Idempotency-Key')).not.toBe(before.headers.get('Idempotency-Key'));
  expect(next.body.occurredAt).not.toBe(before.body.occurredAt);
};

describe('M-01-16 생산창고 출고 — 목록 범위', () => {
  it('FR-020a 기기에 생산 창고가 연결돼 있으면 그 창고 지시서만 — wholeLot=true · REGISTERED · warehouseId', async () => {
    const { listQueries } = mount({
      terminal: { warehouseId: 31, warehouseName: '1라인 생산창고' },
    });

    expect(await orderRow(/PK-45/)).toEqual(['사출 1호기', 'AD9001-00041', 'WO-31']);
    expect(screen.getByRole('heading', { name: `${t.list.heading}1` })).toBeTruthy();
    const query = Object.fromEntries(listQueries.at(-1) ?? []);
    expect(query).toMatchObject({ wholeLot: 'true', statusCode: 'REGISTERED', warehouseId: '31' });
  });

  it('FR-020a · T-4 연결이 없으면 창고별로 묶고 창고 선택 — 선택한 창고는 기기에 기억한다', async () => {
    const user = userEvent.setup();
    mount({
      orders: [
        order(),
        order({ pickingOrderId: 46, pickingOrderNo: 'PK-46', pickedLotCount: 2 }),
        order({ pickingOrderId: 51, pickingOrderNo: 'PK-51', warehouseId: 32 }),
      ],
    });

    expect(await screen.findByRole('radio', { name: t.list.all(3) })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(
      screen.getByRole('radio', { name: t.list.warehouseChip('2라인 생산창고', 1) }),
    ).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByRole('radiogroup', { name: t.list.chooseWarehouse })).toBeTruthy();
    expect(t.list.warehouseChip('2라인 생산창고', 1)).toBe('2라인 생산창고 (1)');
    expect(screen.getByRole('heading', { name: '1라인 생산창고' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: '2라인 생산창고' })).toBeTruthy();
    expect(await orderTr(/PK-46/)).toHaveAttribute('data-picked', 'true');
    expect(await orderTr(/PK-45/)).not.toHaveAttribute('data-picked');
    expect((await orderRow(/PK-46/))[0]).toBe(`사출 1호기${t.list.picking}`);

    await user.click(
      screen.getByRole('radio', { name: t.list.warehouseChip('2라인 생산창고', 1) }),
    );
    expect(
      screen.getByRole('radio', { name: t.list.warehouseChip('2라인 생산창고', 1) }),
    ).toHaveAttribute('aria-checked', 'true');
    expect(screen.queryByRole('button', { name: /PK-45/ })).toBeNull();
    expect(screen.getByRole('button', { name: /PK-51/ })).toBeTruthy();
    await waitFor(() => expect(store.get(CHOSEN_WAREHOUSE_KEY)).toBe('32'));
  });

  it('추가 요청서만 라인 이름 옆에 「추가」를 표시하고 순서는 바꾸지 않는다', async () => {
    mount({
      terminal: { warehouseId: 31, warehouseName: '1라인 생산창고' },
      orders: [
        order(),
        order({ pickingOrderId: 46, pickingOrderNo: 'PK-46', additional: true }),
        order({ pickingOrderId: 47, pickingOrderNo: 'PK-47', additional: false }),
      ],
    });

    expect((await orderRow(/PK-45/))[0]).toBe('사출 1호기');
    expect((await orderRow(/PK-46/))[0]).toBe(`사출 1호기${t.list.additional}`);
    expect((await orderRow(/PK-47/))[0]).toBe('사출 1호기');
    expect(
      screen
        .getAllByRole('button', { name: /PK-4\d/ })
        .map((each) => each.getAttribute('aria-label')),
    ).toEqual([45, 46, 47].map((no) => expect.stringContaining(`PK-${String(no)}`)));
  });

  it('재고 없는 지시서는 접어 두고 건수는 배지처럼 재고 있는 것만 센다', async () => {
    const user = userEvent.setup();
    mount({
      terminal: { warehouseId: 31, warehouseName: '1라인 생산창고' },
      orders: [
        order(),
        order({ pickingOrderId: 46, pickingOrderNo: 'PK-46', stockAvailable: false }),
        order({ pickingOrderId: 47, pickingOrderNo: 'PK-47', stockAvailable: false }),
      ],
    });

    expect(await orderRow(/PK-45/)).toEqual(['사출 1호기', 'AD9001-00041', 'WO-31']);
    expect(screen.getByRole('heading', { name: `${t.list.heading}1` })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /PK-46/ })).toBeNull();

    const fold = screen.getByRole('button', { name: t.list.noStockToggle(2, false) });
    expect(fold).toHaveAttribute('aria-expanded', 'false');
    await user.click(fold);
    expect(screen.getByRole('button', { name: t.list.noStockToggle(2, true) })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    expect(await screen.findByRole('button', { name: /PK-47/ })).toBeTruthy();
  });

  it('재고 있는 요청서가 하나도 없으면 지금 출고할 수 있는 것이 없다고 알린다', async () => {
    mount({
      terminal: { warehouseId: 31, warehouseName: '1라인 생산창고' },
      orders: [order({ pickingOrderId: 46, pickingOrderNo: 'PK-46', stockAvailable: false })],
    });

    expect(await screen.findByText(t.list.noneWorkable)).toBeTruthy();
    expect(screen.getByRole('button', { name: t.list.noStockToggle(1, false) })).toBeTruthy();
    expect(screen.queryByText(t.list.none)).toBeNull();
  });

  it('계획 날짜 · 교대로 묶고 묶음 안은 계획 시작 이른 차례, 계획이 없으면 맨 아래', async () => {
    const NIGHT = {
      shiftId: 2,
      shiftCode: 'S02',
      shiftName: 'NIGHT',
      startTime: '18:00:00',
      endTime: '06:00:00',
    };
    mount({
      terminal: { warehouseId: 31, warehouseName: '1라인 생산창고' },
      orders: [
        order({
          pickingOrderId: 61,
          pickingOrderNo: 'PK-61',
          workOrderNo: 'WO-61',
          plannedStartAt: '2026-12-03T02:00:00+07:00',
          plannedShift: NIGHT,
        }),
        order({
          pickingOrderId: 62,
          pickingOrderNo: 'PK-62',
          workOrderNo: 'WO-62',
          plannedStartAt: '2026-12-02T10:30:00+07:00',
        }),
        order({
          pickingOrderId: 63,
          pickingOrderNo: 'PK-63',
          workOrderNo: 'WO-63',
          plannedStartAt: null,
          planDate: null,
          plannedShift: null,
          productionLine: null,
          workOrderItem: null,
        }),
        order({ pickingOrderId: 64, pickingOrderNo: 'PK-64', workOrderNo: 'WO-64' }),
      ],
    });

    await screen.findByRole('button', { name: /PK-64/ });
    const table = screen.getByRole('table');
    const lines = within(table)
      .getAllByRole('row')
      .slice(1)
      .map(
        (row) => row.querySelector('th')?.textContent ?? row.querySelector('button')?.textContent,
      );
    expect(lines).toEqual([
      `${t.list.planDay('12-02', '수')} DAY${t.list.shiftSpan('06:00', '18:00')}${t.list.planCount(2)}`,
      'WO-64',
      'WO-62',
      `${t.list.planDay('12-02', '수')} NIGHT${t.list.shiftSpan('18:00', '06:00')}${t.list.planCount(1)}`,
      'WO-61',
      `${t.list.noPlan}${t.list.planCount(1)}`,
      'WO-63',
    ]);
    expect(await orderRow(/PK-63/)).toEqual(['', '', 'WO-63']);
  });

  it('FR-020a 기기에 기억된 창고로 다시 연다', async () => {
    store.set(CHOSEN_WAREHOUSE_KEY, '32');
    mount({
      orders: [order(), order({ pickingOrderId: 51, pickingOrderNo: 'PK-51', warehouseId: 32 })],
    });

    expect(await screen.findByRole('button', { name: /PK-51/ })).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('button', { name: /PK-45/ })).toBeNull());
  });

  it('FR-020a 작업 창고가 생산 창고가 아니면 그 창고를 말하는 안내만 — 목록을 묻지 않는다', async () => {
    const { listQueries } = mount({ terminal: { warehouseId: 11, warehouseName: '자재창고' } });

    expect(await screen.findByText('지금 작업 창고는 생산 창고가 아닙니다')).toBeTruthy();
    expect(
      screen.getByText(
        '작업 창고는 자재창고입니다. 생산창고 출고는 생산 창고에서만 할 수 있습니다.',
      ),
    ).toBeTruthy();
    expect(listQueries).toHaveLength(0);
  });
});

describe('M-01-16 생산창고 출고 — 피킹', () => {
  it('US2-1 · T-1 · T-3 라인을 선택하지 않고 스캔하면 LOT 을 통째로 집고 피킹한 목록 · 피킹할 수량이 바뀐다(수량 입력 없음)', async () => {
    const user = userEvent.setup();
    const { sent } = mount();
    await openOrder(user);

    expect(
      within(screen.getByRole('table', { name: t.order.summary.heading }))
        .getAllByRole('columnheader')
        .map((each) => each.textContent),
    ).toEqual(['No', t.order.summary.item, t.order.lotSheet.location, t.order.summary.picked]);
    expect(summaryRow('RM-1020')).toEqual(['RM-1020커버 플레이트', 'L1-03외 1곳', '0/200 EA', '']);
    expect(screen.queryByRole('button', { name: t.order.lotSheet.open('ML-A') })).toBeNull();
    expect(screen.queryByRole('spinbutton')).toBeNull();

    await scan(user, 'ML-A');

    expect(await screen.findByText(t.order.picked.mark)).toBeTruthy();
    expect(summaryRow('RM-1020')).toEqual(['RM-1020커버 플레이트', 'L2-01', '100/200 EA', '']);
    expect(lotLine('ML-A')?.getAttribute('data-picked')).toBe('true');
    expect(sent[0]?.path).toBe('/logistics/picking-orders/45:pick-lot');
    expect(Object.keys(sent[0]?.body ?? {}).sort()).toEqual([
      'businessDate',
      'lotNo',
      'occurredAt',
    ]);
    expect(sent[0]?.headers.get('Idempotency-Key')).toBeTruthy();
    expect(sent[0]?.headers.get('X-Worker-No')).toBe('900028');
  });

  it('US2-2 안내에 없는 같은 자재 LOT 도 집히고 피킹 완료(초과)을 보인다, 다 피킹한 자재의 위치 안내는 사라진다', async () => {
    const user = userEvent.setup();
    mount();
    await openOrder(user);
    await scan(user, 'ML-A');
    await screen.findByText(t.order.picked.mark);
    await scan(user, 'ML-C');

    expect(await screen.findByText(t.order.picked.mark)).toBeTruthy();
    expect(screen.getByText(t.order.pickedFull('30 EA'))).toBeTruthy();
    expect(lotLine('ML-C')?.getAttribute('data-picked')).toBe('true');
    expect(summaryRow('RM-1020')).toEqual([
      'RM-1020커버 플레이트',
      '',
      '180/180 EA',
      t.order.summary.fullyPicked,
    ]);
  });

  it('US2-3 · US2-4 · US2-5 거절은 사유 문구 · 오류음, 피킹하지 않는다', async () => {
    const user = userEvent.setup();
    const reasons: Record<string, unknown> = {
      'X-ELSE': {
        conflictCause: 'user',
        code: 'LOT_PICKED_ELSEWHERE',
        message: 'x',
        meta: { pickingOrderNo: 'PK-46' },
      },
      'X-HELD': {
        conflictCause: 'user',
        code: 'LOT_NOT_PICKABLE',
        message: 'x',
        meta: { reasonCode: 'HELD' },
      },
      'X-WH': { conflictCause: 'user', code: 'NOT_IN_WAREHOUSE', message: 'x' },
    };
    mount({
      pickReject: (lotNo) => (reasons[lotNo] === undefined ? undefined : conflict(reasons[lotNo])),
    });
    await openOrder(user);

    await scan(user, 'X-NOPE');
    expect(await screen.findByText(t.reject.itemNotRequired)).toBeTruthy();
    expect(screen.getByText(t.order.notPicked('X-NOPE'))).toBeTruthy();
    await scan(user, 'X-ELSE');
    expect(await screen.findByText(t.reject.lotPickedElsewhereAt('PK-46'))).toBeTruthy();
    await scan(user, 'X-HELD');
    expect(await screen.findByText(t.reject.lotNotPickableWhy('보류'))).toBeTruthy();
    await scan(user, 'X-WH');
    expect(await screen.findByText(t.reject.notInWarehouse)).toBeTruthy();

    await scan(user, 'ML-A');
    await screen.findByText(t.order.picked.mark);
    await scan(user, 'ML-C');
    await screen.findByText(t.order.picked.mark);
    await scan(user, 'ML-B');
    expect(await screen.findByText(t.reject.noRemainingNeed)).toBeTruthy();
    expect(tone.played).toBe(5);
  });

  it('US2-6 이미 피킹한 LOT 을 다시 스캔하면 알리기만 하고 두 번 세지 않는다', async () => {
    const user = userEvent.setup();
    mount();
    await openOrder(user);
    await scan(user, 'ML-A');
    await screen.findByText(t.order.picked.mark);
    await scan(user, 'ML-A');

    expect(await screen.findByText(t.order.alreadyPicked)).toBeTruthy();
    expect(summaryRow('RM-1020')[2]).toBe('100/200 EA');
  });

  it('US2-7 피킹 취소하면 그 LOT 이 빠지고 피킹할 수량이 다시 는다', async () => {
    const user = userEvent.setup();
    const { sent } = mount();
    await openOrder(user);
    await scan(user, 'ML-A');
    await screen.findByText(t.order.picked.mark);

    await user.click(screen.getByRole('button', { name: t.order.lotSheet.open('ML-A') }));
    const sheet = await screen.findByRole('dialog', { name: t.order.lotSheet.title });
    expect(within(sheet).getByText('ML-A')).toBeTruthy();
    await user.click(
      within(sheet).getByRole('button', { name: t.order.picked.unpickLabel('ML-A') }),
    );
    const confirm = await screen.findByRole('dialog', { name: t.order.picked.confirmTitle });
    expect(confirm).toHaveTextContent(t.order.picked.confirmBody('100 EA'));
    expect(sent.some((each) => each.path.endsWith(':unpick-lot'))).toBe(false);
    await user.click(within(confirm).getByRole('button', { name: t.order.picked.unpick }));

    expect(await screen.findByText(t.order.unpickedTitle('ML-A'))).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: t.order.lotSheet.title })).toBeNull();
    expect(sent.at(-1)).toMatchObject({
      path: '/logistics/picking-orders/45:unpick-lot',
      body: { lotId: 101 },
    });
    expect(summaryRow('RM-1020')[2]).toBe('0/200 EA');
    expect(screen.queryByRole('button', { name: t.order.lotSheet.open('ML-A') })).toBeNull();
    expect(guidedPlaces('RM-1020')).toContain('L1-03');
  });
});

describe('M-01-16 생산창고 출고 — 출고 완료', () => {
  it('US3-1 피킹 0건 → 알림 · 나갈 LOT 을 자재별로 → 「확인 완료」 → 결과(분할 라벨 안내 없음)', async () => {
    const user = userEvent.setup();
    const { sent } = mount();
    await openOrder(user);

    await user.click(screen.getByRole('button', { name: t.order.complete }));

    const sheet = await screen.findByRole('dialog', { name: t.complete.title });
    expect(within(sheet).getByText(t.complete.warn)).toBeTruthy();
    expect(within(sheet).getByText(t.complete.counts(2, 4))).toBeTruthy();
    expect(within(sheet).getByText(t.complete.itemSum('150 EA', '200 EA', '50 EA'))).toBeTruthy();
    expect(
      within(within(sheet).getByRole('list', { name: 'RM-1020' })).getAllByRole('listitem'),
    ).toHaveLength(2);

    await user.click(within(sheet).getByRole('button', { name: t.complete.confirm }));

    expect(await screen.findByText(t.result.title)).toBeTruthy();
    expect(
      screen.getByText(t.result.summary('GI-2612-0112', 4, t.result.modeUnpicked)),
    ).toBeTruthy();
    expect(screen.queryByText(/라벨/)).toBeNull();
    expect(sent.at(-1)).toMatchObject({
      path: '/logistics/picking-orders/45:complete',
      body: { token: 't1', confirmUnpicked: true },
    });
    expect(sent.at(-1)?.body.businessDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(sent.at(-1)?.body.occurredAt).toBeTruthy();
    expect(sent.at(-1)?.headers.get('Idempotency-Key')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: t.result.next }));
    expect(await screen.findByRole('button', { name: /PK-45/ })).toBeTruthy();
  });

  it('초과 출고가 없으면 결과 화면 없이 목록으로 돌아가 결과를 띠로 보인다', async () => {
    const user = userEvent.setup();
    mount({
      lines: [
        baseLine({ plannedQty: 150 }),
        baseLine({
          pickingLineId: 3,
          lineNo: 3,
          ...PAD,
          lotId: 201,
          lotNo: 'SP-1',
          plannedQty: 60,
        }),
      ],
    });
    await openOrder(user);
    await user.click(screen.getByRole('button', { name: t.order.complete }));
    const sheet = await screen.findByRole('dialog', { name: t.complete.title });
    await user.click(within(sheet).getByRole('button', { name: t.complete.confirm }));

    expect(await screen.findByText(resultTitle('RM-1020 외 1품목 출고 완료'))).toBeTruthy();
    expect(screen.getByText(t.result.brief('GI-2612-0112', 2))).toBeTruthy();
    expect(screen.queryByText(t.result.excess)).toBeNull();
    expect(await screen.findByRole('button', { name: /PK-45/ })).toBeTruthy();
  });

  it('US3-1 알림에서 「취소」하면 아무것도 보내지 않는다', async () => {
    const user = userEvent.setup();
    const { sent } = mount();
    await openOrder(user);
    await user.click(screen.getByRole('button', { name: t.order.complete }));
    const sheet = await screen.findByRole('dialog', { name: t.complete.title });

    await user.click(within(sheet).getByRole('button', { name: t.complete.cancel }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(sent).toHaveLength(0);
  });

  it('피킹 0건 알림 LOT 목록 — 자재별로 펼쳐 있고, 자재마다 접기 · 모두 접기/펼치기', async () => {
    const user = userEvent.setup();
    mount();
    await openOrder(user);
    await user.click(screen.getByRole('button', { name: t.order.complete }));
    const sheet = await screen.findByRole('dialog', { name: t.complete.title });

    const cover = within(sheet).getByRole('button', { name: /RM-1020/ });
    expect(cover).toHaveAttribute('aria-expanded', 'true');
    await user.click(cover);
    expect(within(sheet).queryByRole('list', { name: 'RM-1020' })).toBeNull();
    expect(within(sheet).getByRole('list', { name: 'RM-2210' })).toBeTruthy();

    await user.click(within(sheet).getByRole('button', { name: t.complete.foldAll }));
    expect(within(sheet).queryAllByRole('list')).toHaveLength(0);
    await user.click(within(sheet).getByRole('button', { name: t.complete.unfoldAll }));
    expect(within(sheet).getAllByRole('list')).toHaveLength(2);
  });

  it('US3-2 다 집었으면 알림 없이 일반 확인 — 피킹한 LOT 만, confirmUnpicked 없이', async () => {
    const user = userEvent.setup();
    const { sent } = mount();
    await openOrder(user);
    for (const [lotNo, qty] of [
      ['ML-A', '100 EA'],
      ['ML-C', '80 EA'],
      ['SP-1', '40 EA'],
      ['SP-2', '40 EA'],
    ] as const) {
      await scan(user, lotNo);
      await screen.findByText(t.order.picked.mark);
    }
    expect(await screen.findByText(t.order.allPicked)).toBeTruthy();

    await user.click(screen.getByRole('button', { name: t.order.complete }));
    const sheet = await screen.findByRole('dialog', { name: t.complete.title });
    expect(within(sheet).queryByText(t.complete.warn)).toBeNull();
    expect(within(sheet).getByText(t.complete.pickedLots(4))).toBeTruthy();
    expect(
      within(sheet).getByText(t.complete.pickedItem('커버 플레이트', '150 EA', '180 EA', '30 EA')),
    ).toBeTruthy();

    await user.click(within(sheet).getByRole('button', { name: t.complete.issue }));

    expect(
      await screen.findByText(t.result.summary('GI-2612-0112', 4, t.result.modePicked)),
    ).toBeTruthy();
    expect(sent.at(-1)?.body).toMatchObject({ token: 't1' });
    expect(sent.at(-1)?.body).not.toHaveProperty('confirmUnpicked');
    expect(sent.at(-1)?.body.businessDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  }, 15_000);

  it('US3-3 출고 완료 단추는 덜 집어도 누를 수 있고, 누르면 막힘 안내 · 덜 피킹한 자재 · 다음 위치', async () => {
    const user = userEvent.setup();
    const { sent } = mount();
    await openOrder(user);
    await scan(user, 'SP-1');
    await screen.findByText(t.order.picked.mark);

    const button = screen.getByRole('button', { name: t.order.complete });
    expect(button).toBeEnabled();
    await user.click(button);

    const sheet = await screen.findByRole('dialog', { name: t.complete.blockedTitle });
    expect(within(sheet).getByText(t.complete.incomplete)).toBeTruthy();
    expect(within(sheet).getByText('RM-1020 커버 플레이트')).toBeTruthy();
    expect(within(sheet).getByText('150 EA')).toBeTruthy();
    expect(within(sheet).getByText(t.complete.nextLocation('L1-03', '100 EA'))).toBeTruthy();
    expect(within(sheet).getByText(t.complete.unpickAllHint)).toBeTruthy();

    await user.click(within(sheet).getByRole('button', { name: t.complete.keepPicking }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(sent.filter((each) => each.path.endsWith(':complete'))).toHaveLength(0);
  });

  it('US3-6 확인 창을 띄운 뒤 목록이 바뀌면 출고하지 않고 바뀐 목록으로 다시 묻는다', async () => {
    const user = userEvent.setup();
    const { sent } = mount({
      complete: (_body, calls) => {
        if (calls > 1) return undefined;
        const changed = defaultPreview(startLines(), 't2');
        changed.lots = changed.lots.filter((each) => each.lotNo !== 'ML-B');
        changed.lots.push({
          ...changed.lots[0]!,
          lotId: 104,
          lotNo: 'ML-D',
          qty: 60,
          locationCode: 'L2-02',
        });
        return conflict({
          conflictCause: 'user',
          code: 'COMPLETION_CHANGED',
          message: 'x',
          preview: changed,
        });
      },
    });
    await openOrder(user);
    await user.click(screen.getByRole('button', { name: t.order.complete }));
    await user.click(
      within(await screen.findByRole('dialog', { name: t.complete.title })).getByRole('button', {
        name: t.complete.confirm,
      }),
    );

    const again = await screen.findByRole('dialog', { name: t.complete.changedTitle });
    expect(within(again).getByText(t.complete.changedBody)).toBeTruthy();
    expect(within(again).getByText(t.complete.dropped('ML-B'))).toBeTruthy();
    expect(within(again).getByText('ML-D')).toBeTruthy();

    await user.click(within(again).getByRole('button', { name: t.complete.confirm }));
    expect(await screen.findByText(t.result.title)).toBeTruthy();
    const completes = sent.filter((each) => each.path.endsWith(':complete'));
    expect(completes.map((each) => each.body.token)).toEqual(['t1', 't2']);
    expect(completes[0]?.headers.get('Idempotency-Key')).not.toBe(
      completes[1]?.headers.get('Idempotency-Key'),
    );
  });

  it('US3-6 피킹 0건인데 나갈 LOT 이 없으면 확인 창 없이 「출고할 LOT 이 없습니다」', async () => {
    const user = userEvent.setup();
    const { sent } = mount({
      preview: () =>
        jsonResponse({ mode: 'UNPICKED', token: 't0', lots: [], items: [], blockers: [] }),
    });
    await openOrder(user);
    await user.click(screen.getByRole('button', { name: t.order.complete }));

    expect(await screen.findByText(t.complete.noLots)).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(sent).toHaveLength(0);
  });

  it('출고 완료가 409 STATE_LOCKED 면 보낸 문구(출고할 LOT 이 없습니다)를 보인다', async () => {
    const user = userEvent.setup();
    mount({
      complete: () =>
        conflict({
          conflictCause: 'user',
          code: 'STATE_LOCKED',
          message: '출고할 LOT 이 없습니다',
        }),
    });
    await openOrder(user);
    await user.click(screen.getByRole('button', { name: t.order.complete }));
    await user.click(
      within(await screen.findByRole('dialog', { name: t.complete.title })).getByRole('button', {
        name: t.complete.confirm,
      }),
    );

    expect(await screen.findByText('출고할 LOT 이 없습니다')).toBeTruthy();
  });

  it('FR-015 · T-5 피킹한 LOT 에 보류가 걸려 있으면 아무것도 출고하지 않고 LOT · 사유를 보인다', async () => {
    const user = userEvent.setup();
    mount({
      preview: () =>
        jsonResponse({
          mode: 'PICKED',
          token: 't9',
          lots: [],
          items: [],
          blockers: [{ code: 'LOT_HELD', lotNo: 'ML-C', reasonCode: 'FOREIGN_MATTER_SUSPECTED' }],
        }),
    });
    await openOrder(user);
    await user.click(screen.getByRole('button', { name: t.order.complete }));

    const sheet = await screen.findByRole('dialog', { name: t.complete.blockedTitle });
    expect(within(sheet).getByText(t.complete.held)).toBeTruthy();
    expect(await within(sheet).findByText(t.complete.heldLot('ML-C', '이물 의심'))).toBeTruthy();
    await user.click(within(sheet).getByRole('button', { name: t.complete.close }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('FR-016 이미 완료된 지시서면 두 번 나가지 않고 완료한 사람 · 시각과 「목록으로」', async () => {
    const user = userEvent.setup();
    mount({
      complete: () =>
        conflict({
          conflictCause: 'user',
          code: 'ALREADY_COMPLETED',
          message: 'x',
          meta: { completedByName: '2041', completedAt: '2026-12-02T03:42:00Z' },
        }),
    });
    await openOrder(user);
    await user.click(screen.getByRole('button', { name: t.order.complete }));
    await user.click(
      within(await screen.findByRole('dialog', { name: t.complete.title })).getByRole('button', {
        name: t.complete.confirm,
      }),
    );

    const sheet = await screen.findByRole('dialog', { name: t.complete.title });
    expect(await within(sheet).findByText(t.complete.already)).toBeTruthy();
    expect(within(sheet).getByText(/^2041 · /)).toBeTruthy();
    await user.click(within(sheet).getByRole('button', { name: t.complete.toList }));
    expect(await screen.findByRole('button', { name: /PK-45/ })).toBeTruthy();
  });

  it('FR-018 연결이 없으면 「연결된 뒤 다시 해 주세요」 — 스캔 · 출고 완료를 막고 대기열에 넣지 않는다', async () => {
    const user = userEvent.setup();
    const { sent } = mount();
    await openOrder(user);
    setOnline(false);
    globalThis.dispatchEvent(new Event('offline'));

    expect(await screen.findByText(t.order.offlineTitle)).toBeTruthy();
    expect(screen.getByRole('button', { name: t.order.complete })).toBeDisabled();
    const field = screen.getByLabelText(t.order.scan);
    await user.type(field, 'ML-A{Enter}');

    expect(sent).toHaveLength(0);
    expect(store.get('outbox') ?? '[]').toBe('[]');
  });
});

describe('M-01-16 생산창고 출고 — 출고 취소', () => {
  const cancelText = messages.materialPicking.issueCancel;

  it('이 창고에서 확정한 출고를 W/O 로 골라 취소하고 같은 요청서를 바로 다시 피킹한다', async () => {
    const user = userEvent.setup();
    const { sent, issueQueries } = mount({
      terminal: { warehouseId: 31, warehouseName: '1라인 생산창고' },
    });

    await user.click(await screen.findByRole('button', { name: cancelText.open }));
    const row = (
      await screen.findByRole('button', { name: cancelText.choose(ISSUE.goodsIssueNo) })
    ).closest('tr') as HTMLElement;
    expect(within(row).getByText('WO-31')).toBeInTheDocument();
    expect(within(row).getByText(cancelText.itemKinds(2))).toBeInTheDocument();
    expect(issueQueries[0]?.get('sourceWarehouseId')).toBe('31');
    expect(issueQueries[0]?.get('sourceDocumentTypeCode')).toBe('PICKING_ORDER');

    await user.click(row);
    expect(screen.queryByRole('button', { name: cancelText.reasons.qty })).toBeNull();
    await user.click(await screen.findByRole('button', { name: cancelText.reasons.item }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: cancelText.submit })).toBeEnabled(),
    );
    await user.click(screen.getByRole('button', { name: cancelText.submit }));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: cancelText.submit }),
    );

    await user.click(await screen.findByRole('button', { name: cancelText.repick }));
    expect(await screen.findByRole('table', { name: t.order.summary.heading })).toBeInTheDocument();
    const cancel = sent.find((each) => each.path === '/logistics/goods-issues/500:cancel');
    expect(cancel?.headers.get('X-Worker-No')).toBe('900028');
    expect(cancel?.body).toEqual({ cancelReason: cancelText.reasons.item });
  });

  it('뒤로가기는 출고 취소에서 요청서 목록으로 돌아간다', async () => {
    const user = userEvent.setup();
    mount({ terminal: { warehouseId: 31, warehouseName: '1라인 생산창고' } });

    await user.click(await screen.findByRole('button', { name: cancelText.open }));
    await screen.findByRole('button', { name: cancelText.choose(ISSUE.goodsIssueNo) });
    act(() => {
      runBackStep();
    });

    expect(await screen.findByRole('button', { name: /PK-45/ })).toBeInTheDocument();
  });
});

describe('M-01-16 생산창고 출고 — 다시 보내기', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    hoursLater(0);
  });

  it('피킹 결과를 모르면 처음 보낸 그대로, 거절되거나 성공한 뒤에는 새 키와 새 시각으로 보낸다', async () => {
    const user = userEvent.setup();
    const replies = [lost, broken, refused];
    const { sent } = mount({ pickReject: () => replies.shift()?.() });
    await openOrder(user);

    for (let count = 1; count <= 5; count += 1) {
      hoursLater(count * 10);
      await scan(user, 'ML-A');
      await waitFor(() => {
        expect(sent).toHaveLength(count);
      });
    }

    const [first, second, third, afterRefusal, afterSuccess] = sent as [
      Sent,
      Sent,
      Sent,
      Sent,
      Sent,
    ];
    expect(written(second)).toEqual(written(first));
    expect(written(third)).toEqual(written(first));
    expectFresh(afterRefusal, third);
    expect(afterRefusal.body.businessDate).not.toBe(first.body.businessDate);
    expectFresh(afterSuccess, afterRefusal);
  });

  it('피킹 결과를 모르는 채 다른 LOT 을 스캔하면 새 키로 보낸다', async () => {
    const user = userEvent.setup();
    const replies = [lost];
    const { sent } = mount({ pickReject: () => replies.shift()?.() });
    await openOrder(user);

    await scan(user, 'ML-A');
    await waitFor(() => {
      expect(sent).toHaveLength(1);
    });
    hoursLater(1);
    await scan(user, 'ML-B');
    await waitFor(() => {
      expect(sent).toHaveLength(2);
    });

    expectFresh(sent[1]!, sent[0]!);
    expect(sent[1]?.body.lotNo).toBe('ML-B');
  });

  const pickedOnServer = (lines: PickingLine[], ...lotNos: string[]) =>
    lines.map((each) => ({
      ...each,
      pickedQty: lotNos.includes(each.lotNo ?? '') ? each.plannedQty : each.pickedQty,
    }));

  const detailOf = (lines: PickingLine[]) => ({
    pickingOrder: order(),
    lines,
    items: itemsOf(lines),
  });

  it('다시 보낸 피킹이 처음 응답을 받아도 그 사이 다른 PDA 가 피킹한 LOT 을 지우지 않는다', async () => {
    const user = userEvent.setup();
    const lines = startLines();
    const firstResponse = { ...detailOf(pickedOnServer(lines, 'ML-A')), alreadyPicked: false };
    const replies = [lost, () => jsonResponse(firstResponse)];
    const { sent, detailReads } = mount({ lines, pickReject: () => replies.shift()?.() });
    await openOrder(user);

    await scan(user, 'ML-A');
    await waitFor(() => {
      expect(sent).toHaveLength(1);
    });
    lines.splice(0, lines.length, ...pickedOnServer(lines, 'ML-A', 'ML-B'));
    const readsBefore = detailReads.length;
    await scan(user, 'ML-A');

    expect(await screen.findByText(t.order.picked.mark)).toBeTruthy();
    await waitFor(() => {
      expect(lotLine('ML-A')?.getAttribute('data-picked')).toBe('true');
    });
    expect(lotLine('ML-B')?.getAttribute('data-picked')).toBe('true');
    expect(detailReads).toHaveLength(readsBefore + 1);
  });

  it('다시 보낸 피킹 취소가 처음 응답을 받아도 그 사이 다른 PDA 가 피킹한 LOT 을 지우지 않는다', async () => {
    const user = userEvent.setup();
    const initial = startLines();
    const lines = pickedOnServer(initial, 'ML-A');
    const replies = [lost, () => jsonResponse(detailOf(initial))];
    const { sent, detailReads } = mount({ lines, unpickReject: () => replies.shift()?.() });
    await openOrder(user);

    const cancelPick = async () => {
      if (screen.queryByRole('dialog', { name: t.order.lotSheet.title }) === null) {
        await user.click(screen.getByRole('button', { name: t.order.lotSheet.open('ML-A') }));
      }
      await user.click(
        await screen.findByRole('button', { name: t.order.picked.unpickLabel('ML-A') }),
      );
      const confirm = await screen.findByRole('dialog', { name: t.order.picked.confirmTitle });
      await user.click(within(confirm).getByRole('button', { name: t.order.picked.unpick }));
    };

    await cancelPick();
    await waitFor(() => {
      expect(sent).toHaveLength(1);
    });
    lines.splice(0, lines.length, ...pickedOnServer(initial, 'ML-B'));
    const readsBefore = detailReads.length;
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: t.order.picked.confirmTitle })).toBeNull();
    });
    await cancelPick();

    expect(await screen.findByText(t.order.unpickedTitle('ML-A'))).toBeTruthy();
    expect(written(sent[1]!)).toEqual(written(sent[0]!));
    await waitFor(() => {
      expect(lotLine('ML-B')?.getAttribute('data-picked')).toBe('true');
    });
    expect(detailReads).toHaveLength(readsBefore + 1);
  });

  it('처음 보내 성공한 피킹은 상세를 다시 조회하지 않는다', async () => {
    const user = userEvent.setup();
    const { detailReads } = mount();
    await openOrder(user);
    const readsBefore = detailReads.length;

    await scan(user, 'ML-A');
    expect(await screen.findByText(t.order.picked.mark)).toBeTruthy();

    expect(lotLine('ML-A')?.getAttribute('data-picked')).toBe('true');
    expect(detailReads).toHaveLength(readsBefore);
  });

  it('출고 완료 결과를 모르면 처음 보낸 그대로, 거절된 뒤에는 새 키와 새 시각으로 보낸다', async () => {
    const user = userEvent.setup();
    const replies = [lost, broken, refused];
    const { sent } = mount({ complete: () => replies.shift()?.() });
    await openOrder(user);

    for (let count = 1; count <= 4; count += 1) {
      hoursLater(count * 10);
      await user.click(screen.getByRole('button', { name: t.order.complete }));
      const sheet = await screen.findByRole('dialog');
      await user.click(within(sheet).getByRole('button', { name: t.complete.confirm }));
      await waitFor(() => {
        expect(sent).toHaveLength(count);
      });
      if (count < 4) {
        await waitFor(() => {
          expect(screen.queryByRole('dialog')).toBeNull();
        });
      }
    }

    const [first, second, third, afterRefusal] = sent as [Sent, Sent, Sent, Sent];
    expect(first.body).toMatchObject({ token: 't1', confirmUnpicked: true });
    expect(written(second)).toEqual(written(first));
    expect(written(third)).toEqual(written(first));
    expectFresh(afterRefusal, third);
  });
});

describe('실재고 부족', () => {
  const s = messages.stockShortage;
  const shortagePlace = (locationId: number) => ({
    locationId,
    locationCode: `L9-0${String(locationId)}`,
    locationAlias: null,
    shortageQty: 100,
  });
  const recordedAs = (...locationIds: number[]) =>
    conflict({
      conflictCause: 'user',
      code: 'LOT_NOT_PICKABLE',
      message: 'x',
      meta: { reasonCode: 'SHORTAGE_RECORDED', locations: locationIds.map(shortagePlace) },
    });

  it('스캔 결과가 떠 있어도 카드를 누르면 방금 스캔한 품목의 다음 위치를 기록한다', async () => {
    const user = userEvent.setup();
    const { sent } = mount({
      lines: startLines().map((each) => ({ ...each, locationId: each.pickingLineId })),
    });
    await openOrder(user);
    await scan(user, 'SP-1');
    await screen.findByText(t.order.picked.mark);
    await user.click(screen.getByRole('button', { name: s.card('RM-2210') }));
    await user.click(screen.getByRole('button', { name: s.name }));
    const dialog = await screen.findByRole('dialog', { name: s.title });
    const reason = within(dialog).getByRole('button', { name: s.reasons.DEFECTIVE });
    await waitFor(() => expect(reason).toBeEnabled());
    await scan(user, 'ML-A');
    await user.click(reason);

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(sent.map((each) => each.path)).toEqual([
      '/logistics/picking-orders/45:pick-lot',
      '/inventory/stock-shortages',
    ]);
    expect(sent[1]?.headers.get('X-Worker-No')).toBe('900028');
    expect(sent[1]?.body).toEqual({
      locationId: 4,
      itemId: 20,
      reasonCode: 'DEFECTIVE',
      expectedQty: 120,
      pickingOrderId: 45,
    });
  });

  it('부족으로 기록한 LOT은 기록을 취소하고 새 키로 다시 피킹한 뒤 기다리던 스캔을 잇는다', async () => {
    const user = userEvent.setup();
    const replies = [recordedAs(7)];
    const { sent } = mount({
      pickReject: () => replies.shift(),
      releaseReject: () =>
        jsonResponse(
          { errors: [{ scope: 'screen', code: 'STATE_LOCKED', message: 'x' }] },
          { status: 400 },
        ),
    });
    await openOrder(user);
    screen.getByLabelText(t.order.scan).focus();
    scanLikeDevice('ML-A');
    scanLikeDevice('SP-1');
    const dialog = await screen.findByRole('dialog', { name: s.found.title });
    await scan(user, 'ML-B');
    await user.click(within(dialog).getByRole('button', { name: s.found.proceed }));

    await waitFor(() => expect(sent).toHaveLength(4));
    expect(sent.map((each) => each.body.lotNo ?? each.body)).toEqual([
      'ML-A',
      { lotId: 101, locationId: 7 },
      'ML-A',
      'SP-1',
    ]);
    expect(sent[2]?.headers.get('Idempotency-Key')).not.toBe(
      sent[0]?.headers.get('Idempotency-Key'),
    );
  });

  it('부족 위치가 여럿이면 고른 위치의 기록만 취소하고, 닫으면 아무것도 보내지 않는다', async () => {
    const user = userEvent.setup();
    const replies = [recordedAs(7, 8), recordedAs(7, 8)];
    const { sent } = mount({ pickReject: () => replies.shift() });
    await openOrder(user);
    await scan(user, 'ML-A');
    await user.click(await screen.findByRole('button', { name: /L9-08/ }));
    await user.click(await screen.findByRole('button', { name: s.found.close }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(sent).toHaveLength(1);

    await scan(user, 'ML-A');
    await user.click(await screen.findByRole('button', { name: /L9-08/ }));
    await user.click(await screen.findByRole('button', { name: s.found.proceed }));
    await waitFor(() => expect(sent).toHaveLength(4));
    expect(sent[2]?.body).toEqual({ lotId: 101, locationId: 8 });
  });
});
