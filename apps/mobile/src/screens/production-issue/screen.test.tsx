import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, type ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { useWorkerSession } from '../../patterns/worker-session';
import type { PickingLine, PickingOrder, Preview, WholeLotItem } from './model';
import { CHOSEN_WAREHOUSE_KEY } from './queries';
import { ProductionIssueScreen } from './screen';

/*
 * M-01-16 생산창고 출고(피처 021 T031 · 시안 3판). 합성값만 쓴다. 예시는 시안과 같다 — 지시서 PK-45(1라인 생산창고),
 * 커버 플레이트(RM-1020) 요청 150 · 추천 ML-A 100 · ML-B 100, 실리콘 패드(RM-2210) 요청 60 · 추천 SP-1 40 · SP-2 40.
 */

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
  ...overrides,
});

const baseLine = (overrides: Partial<PickingLine>): PickingLine => ({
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

/** 추천 외로 집을 수 있는 LOT — 같은 자재 · 같은 창고. */
const OUTSIDE: Record<string, { itemId: number; lotId: number; qty: number; location: string }> = {
  'ML-C': { itemId: 10, lotId: 103, qty: 80, location: 'L1-05' },
};

const REQUESTED: Record<number, number> = { 10: 150, 20: 60 };

/** 서버와 같은 셈(계약 §4) — 피킹 0건이면 출고 예정 = 추천 합, 아니면 집은 합. */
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

/** 기본 미리보기 — 서버 판정과 같은 모양(피킹 0건 = 추천 전부, 다 집음 = 집은 LOT, 덜 집음 = 막힘). */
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
  preview?: (lines: PickingLine[], calls: number) => Response | undefined;
  complete?: (body: Record<string, unknown>, calls: number) => Response | undefined;
}

const mount = (options: MountOptions = {}) => {
  const lines = options.lines ?? startLines();
  const sent: Sent[] = [];
  const listQueries: URLSearchParams[] = [];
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
      respond: () => jsonResponse(detail()),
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
  ]);

  renderWithProviders(
    <MemoryRouter>
      <SignedIn>
        <ProductionIssueScreen />
      </SignedIn>
    </MemoryRouter>,
    { fetch },
  );

  return { sent, listQueries, lines };
};

type User = ReturnType<typeof userEvent.setup>;

const openOrder = async (user: User) => {
  await user.click(await screen.findByRole('button', { name: /PK-45/ }));
  await screen.findByRole('table', { name: t.order.summary.heading });
};

const scan = async (user: User, value: string) => {
  await user.click(screen.getByRole('button', { name: t.order.manual }));
  const field = screen.getByLabelText(t.order.scan);
  await user.clear(field);
  await user.type(field, value);
  await user.click(screen.getByRole('button', { name: t.order.manual }));
};

/** 자재 · LOT 표의 자재 줄 — [자재, 요청, 피킹, 남음, 상태(피킹 완료 · 피킹할 LOT 없음)]. */
const summaryRow = (itemCode: string) => {
  const row = screen.getByRole('row', { name: itemCode });
  const cells = within(row)
    .getAllByRole('cell')
    /* 끝 칸의 › 는 아이콘 글꼴 글자라 뺀다. */
    .map((each) => each.textContent?.replace('chevron_right', ''));
  return [...cells.slice(1), within(row).queryByRole('img')?.getAttribute('aria-label') ?? ''];
};

/** LOT 줄 — 자재 줄 아래 붙는 한 줄(피킹한 LOT 은 data-picked). */
const lotLine = (lotNo: string) =>
  screen.getByRole('button', { name: t.order.lotSheet.open(lotNo) }).closest('tr');

/** 지시서 표의 한 줄 — [No, W/O, 자재, 피킹 LOT]. */
const orderRow = async (orderNo: RegExp) =>
  within((await screen.findByRole('button', { name: orderNo })).closest('tr') as HTMLElement)
    .getAllByRole('cell')
    /* 끝 칸의 › 는 아이콘 글꼴 글자라 뺀다. */
    .map((each) => each.textContent?.replace('chevron_right', ''));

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
});

describe('M-01-16 생산창고 출고 — 목록 범위', () => {
  it('FR-020a 기기에 생산 창고가 연결돼 있으면 그 창고 지시서만 — wholeLot=true · REGISTERED · warehouseId', async () => {
    const { listQueries } = mount({
      terminal: { warehouseId: 31, warehouseName: '1라인 생산창고' },
    });

    /* 창고는 앱바가 말한다 — 「기기 창고, …」 문장 없이 제목과 번호 표(PDA 최근 화면 정돈 2026-12-10). */
    expect(await orderRow(/PK-45/)).toEqual(['1', 'WO-31', '2', '0']);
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

    expect(await screen.findByRole('button', { name: t.list.all(3) })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    /* T-4 수는 이름과 갈라 괄호로, 고른 칩은 채움. */
    expect(screen.getByRole('button', { name: t.list.all(3) })).toHaveClass('pda-button--filled');
    expect(
      screen.getByRole('button', { name: t.list.warehouseChip('2라인 생산창고', 1) }),
    ).toHaveClass('pda-button--outlined');
    expect(t.list.warehouseChip('2라인 생산창고', 1)).toBe('2라인 생산창고 (1)');
    expect(screen.getByText(t.list.noDeviceWarehouse)).toBeTruthy();
    expect(screen.getByRole('heading', { name: '1라인 생산창고' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: '2라인 생산창고' })).toBeTruthy();
    expect((await orderRow(/PK-46/)).at(-1)).toBe('2');

    await user.click(
      screen.getByRole('button', { name: t.list.warehouseChip('2라인 생산창고', 1) }),
    );
    expect(screen.queryByRole('button', { name: /PK-45/ })).toBeNull();
    expect(screen.getByRole('button', { name: /PK-51/ })).toBeTruthy();
    await waitFor(() => expect(store.get(CHOSEN_WAREHOUSE_KEY)).toBe('32'));
  });

  it('FR-020a 기기에 기억된 창고로 다시 연다', async () => {
    store.set(CHOSEN_WAREHOUSE_KEY, '32');
    mount({
      orders: [order(), order({ pickingOrderId: 51, pickingOrderNo: 'PK-51', warehouseId: 32 })],
    });

    expect(await screen.findByRole('button', { name: /PK-51/ })).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('button', { name: /PK-45/ })).toBeNull());
  });

  /* 전에는 어느 창고든 「자재창고에 연결되어 있습니다」라고 했다 — 지정된 창고를 그대로 말한다(PDA 사용성 점검 2-3). */
  it('FR-020a 생산 창고가 아닌 기기는 지정된 창고를 말하는 안내만 — 목록을 묻지 않는다', async () => {
    const { listQueries } = mount({ terminal: { warehouseId: 11, warehouseName: '자재창고' } });

    expect(await screen.findByText('이 기기에 지정된 창고는 생산 창고가 아닙니다')).toBeTruthy();
    expect(
      screen.getByText(
        '지정된 창고는 자재창고입니다. 생산창고 출고는 생산 창고가 지정된 기기에서 할 수 있습니다.',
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

    /* LOT 통째 규칙은 작업 카드 「자세히」 안에만 — 띠로 펼쳐 두지 않는다(PDA 최근 화면 정돈 2026-12-10). */
    expect(screen.getByText(t.order.rule.title)).not.toBeVisible();
    await user.click(screen.getByRole('button', { name: messages.taskFlow.header.more }));
    expect(screen.getByText(t.order.rule.title)).toBeVisible();
    expect(screen.getByText(t.order.rule.scan)).toBeVisible();
    expect(screen.getByText(t.order.rule.other)).toBeVisible();
    /* 자재 줄은 요청 · 피킹 · 남음 세 칸 — 출고 예정 · 초과는 출고 완료 확인 창이 말한다. */
    expect(
      within(screen.getByRole('table', { name: t.order.summary.heading }))
        .getAllByRole('columnheader')
        .map((each) => each.textContent),
    ).toEqual([
      'No',
      t.order.summary.item,
      t.order.summary.requested,
      t.order.summary.picked,
      t.order.summary.remaining,
    ]);
    expect(summaryRow('RM-1020')).toEqual(['RM-1020', '150', '0', '150', '']);
    expect(lotLine('ML-A')?.getAttribute('data-picked')).toBeNull();
    expect(screen.queryByRole('spinbutton')).toBeNull();

    await scan(user, 'ML-A');

    expect(await screen.findByText(t.order.pickedTitle('ML-A', '100 EA'))).toBeTruthy();
    expect(summaryRow('RM-1020')).toEqual(['RM-1020', '150', '100', '50', '']);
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

  it('US2-2 추천에 없는 같은 자재 LOT 도 집히고 「추천 LOT 외」 · 피킹 완료(초과)을 보인다, 남은 추천 LOT 은 사라진다', async () => {
    const user = userEvent.setup();
    mount();
    await openOrder(user);
    await scan(user, 'ML-A');
    await screen.findByText(t.order.pickedTitle('ML-A', '100 EA'));
    await scan(user, 'ML-C');

    expect(await screen.findByText(t.order.pickedTitle('ML-C', '80 EA'))).toBeTruthy();
    expect(
      screen.getByText(`${t.order.pickedOutside} · ${t.order.pickedFull('커버 플레이트', '30')}`),
    ).toBeTruthy();
    expect(lotLine('ML-C')?.getAttribute('data-picked')).toBe('true');
    expect(lotLine('ML-C')).toHaveTextContent(t.order.picked.outside);
    expect(summaryRow('RM-1020')).toEqual([
      'RM-1020',
      '150',
      '180',
      '0',
      t.order.summary.fullyPicked,
    ]);
    /* 다 피킹한 자재의 남은 추천 LOT 은 표에서 빠진다. */
    expect(screen.queryByRole('button', { name: t.order.lotSheet.open('ML-B') })).toBeNull();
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
    await screen.findByText(t.order.pickedTitle('ML-A', '100 EA'));
    await scan(user, 'ML-C');
    await screen.findByText(t.order.pickedTitle('ML-C', '80 EA'));
    await scan(user, 'ML-B');
    expect(await screen.findByText(t.reject.noRemainingNeed)).toBeTruthy();
    expect(tone.played).toBe(5);
  });

  it('US2-6 이미 피킹한 LOT 을 다시 스캔하면 알리기만 하고 두 번 세지 않는다', async () => {
    const user = userEvent.setup();
    mount();
    await openOrder(user);
    await scan(user, 'ML-A');
    await screen.findByText(t.order.pickedTitle('ML-A', '100 EA'));
    await scan(user, 'ML-A');

    expect(await screen.findByText(t.order.alreadyPicked)).toBeTruthy();
    expect(summaryRow('RM-1020')[2]).toBe('100');
  });

  it('FR-010 추천 순서가 앞선 LOT 이 남아 있는데 다음 LOT 을 집으면 경고만 하고 집는다', async () => {
    const user = userEvent.setup();
    mount();
    await openOrder(user);
    await scan(user, 'SP-2');

    expect(await screen.findByText(t.order.fifoWarn)).toBeTruthy();
    expect(
      screen.getByText(`${t.order.pickedTitle('SP-2', '40 EA')} · ${t.order.fifoAhead('SP-1')}`),
    ).toBeTruthy();
    expect(summaryRow('RM-2210')[2]).toBe('40');
    expect(tone.played).toBe(0);
  });

  it('US2-7 피킹 취소하면 그 LOT 이 빠지고 피킹할 수량이 다시 는다', async () => {
    const user = userEvent.setup();
    const { sent } = mount();
    await openOrder(user);
    await scan(user, 'ML-A');
    await screen.findByText(t.order.pickedTitle('ML-A', '100 EA'));

    /* 피킹 취소는 LOT 줄을 눌러 여는 시트에 — 줄마다 단추를 세우지 않는다. */
    await user.click(screen.getByRole('button', { name: t.order.lotSheet.open('ML-A') }));
    const sheet = await screen.findByRole('dialog', { name: t.order.lotSheet.title });
    expect(within(sheet).getByText('ML-A')).toBeTruthy();
    await user.click(
      within(sheet).getByRole('button', { name: t.order.picked.unpickLabel('ML-A') }),
    );

    expect(await screen.findByText(t.order.unpickedTitle('ML-A'))).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: t.order.lotSheet.title })).toBeNull();
    expect(sent.at(-1)).toMatchObject({
      path: '/logistics/picking-orders/45:unpick-lot',
      body: { lotId: 101 },
    });
    expect(summaryRow('RM-1020')[3]).toBe('150');
    expect(lotLine('ML-A')?.getAttribute('data-picked')).toBeNull();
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
    expect(within(sheet).getByText(t.complete.itemSum('150', '200', '50'))).toBeTruthy();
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
    /* C-8 — 공장 업무일(필수) · 발생 시각. */
    expect(sent.at(-1)?.body.businessDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(sent.at(-1)?.body.occurredAt).toBeTruthy();
    expect(sent.at(-1)?.headers.get('Idempotency-Key')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: t.result.next }));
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
      await screen.findByText(t.order.pickedTitle(lotNo, qty));
    }
    expect(await screen.findByText(t.order.allPicked)).toBeTruthy();

    await user.click(screen.getByRole('button', { name: t.order.complete }));
    const sheet = await screen.findByRole('dialog', { name: t.complete.title });
    expect(within(sheet).queryByText(t.complete.warn)).toBeNull();
    expect(within(sheet).getByText(t.complete.pickedLots(4))).toBeTruthy();
    expect(
      within(sheet).getByText(t.complete.pickedItem('커버 플레이트', '150', '180', '30')),
    ).toBeTruthy();
    expect(within(sheet).getByText(t.complete.leftover)).toBeTruthy();

    await user.click(within(sheet).getByRole('button', { name: t.complete.issue }));

    expect(
      await screen.findByText(t.result.summary('GI-2612-0112', 4, t.result.modePicked)),
    ).toBeTruthy();
    expect(sent.at(-1)?.body).toMatchObject({ token: 't1' });
    expect(sent.at(-1)?.body).not.toHaveProperty('confirmUnpicked');
    expect(sent.at(-1)?.body.businessDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  }, 15_000);

  it('US3-3 출고 완료 단추는 덜 집어도 누를 수 있고, 누르면 막힘 안내 · 덜 피킹한 자재 · 다음 추천 LOT', async () => {
    const user = userEvent.setup();
    const { sent } = mount();
    await openOrder(user);
    await scan(user, 'SP-1');
    await screen.findByText(t.order.pickedTitle('SP-1', '40 EA'));

    const button = screen.getByRole('button', { name: t.order.complete });
    expect(button).toBeEnabled();
    await user.click(button);

    const sheet = await screen.findByRole('dialog', { name: t.complete.blockedTitle });
    expect(within(sheet).getByText(t.complete.incomplete)).toBeTruthy();
    expect(within(sheet).getByText('RM-1020 커버 플레이트')).toBeTruthy();
    expect(within(sheet).getByText('150 EA')).toBeTruthy();
    expect(within(sheet).getByText(t.complete.nextLot('ML-A', 'L1-03', '100 EA'))).toBeTruthy();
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
    /* 다른 목록은 다른 쓰기다 — 새 멱등 키. */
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
    /* T-5 사유는 공통 코드(LOT_HOLD_REASON) 이름으로. */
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
