import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import { ApiRequestError } from '../../patterns/request';
import {
  completeStateOf,
  completionFailureOf,
  droppedLotsOf,
  groupOrdersByWarehouse,
  isBlockedOffline,
  itemRowsOf,
  listScopeOf,
  pickedItemCountOf,
  pickedLotsOf,
  pickRejectionText,
  previewGroupsOf,
  qtyText,
  nextLocationOf,
  WholeLotRequestError,
  wholeLotFailureOf,
  type PickingLine,
  type PickingOrder,
  type Preview,
  type WholeLotItem,
} from './model';

const t = messages.productionIssue;

const line = (overrides: Partial<PickingLine> = {}): PickingLine => ({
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

const A = line();
const B = line({
  pickingLineId: 2,
  lineNo: 2,
  lotId: 102,
  lotNo: 'ML-B',
  locationCode: 'L2-01',
  pickSequenceRank: 2,
});
const S1 = line({
  pickingLineId: 3,
  lineNo: 3,
  itemId: 20,
  itemCode: 'RM-2210',
  itemName: '실리콘 패드',
  lotId: 201,
  lotNo: 'SP-1',
  locationCode: 'L1-07',
  plannedQty: 40,
  pickSequenceRank: 1,
});
const S2 = line({
  pickingLineId: 4,
  lineNo: 4,
  itemId: 20,
  itemCode: 'RM-2210',
  itemName: '실리콘 패드',
  lotId: 202,
  lotNo: 'SP-2',
  locationCode: 'L1-07',
  plannedQty: 40,
  pickSequenceRank: 2,
});

const item = (overrides: Partial<WholeLotItem> = {}): WholeLotItem => ({
  itemId: 10,
  itemCode: 'RM-1020',
  itemName: '커버 플레이트',
  uomCode: 'EA',
  requestedQty: 150,
  pickedQty: 0,
  remainingQty: 150,
  plannedIssueQty: 200,
  excessQty: 50,
  fullyPicked: false,
  noLotLeft: false,
  locations: [],
  ...overrides,
});

const PAD = item({
  itemId: 20,
  itemCode: 'RM-2210',
  itemName: '실리콘 패드',
  requestedQty: 60,
  remainingQty: 60,
  plannedIssueQty: 80,
  excessQty: 20,
});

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
  plannedStartAt: null,
  planDate: null,
  plannedShift: null,
  productionLine: null,
  workOrderItem: null,
  issueRequestNo: null,
  requestedAt: null,
  requiredAt: null,
  ...overrides,
});

const conflict = (status: number, body: unknown) =>
  new WholeLotRequestError({ kind: 'http', status }, status, body);

describe('M-01-16 자재 요약', () => {
  it('US2-1 · FR-021 품목마다 요청 · 집음 · 피킹할 수량(0 아래는 0) · 출고 예정 · 초과 · 피킹 완료', () => {
    const rows = itemRowsOf([
      item({
        pickedQty: 180,
        remainingQty: -30,
        plannedIssueQty: 180,
        excessQty: 30,
        fullyPicked: true,
      }),
      PAD,
    ]);

    expect(
      rows.map((row) => [
        row.itemCode,
        row.requested,
        row.picked,
        row.remaining,
        row.planned,
        row.excess,
        row.fullyPicked,
      ]),
    ).toEqual([
      ['RM-1020', 150, 180, 0, 180, 30, true],
      ['RM-2210', 60, 0, 60, 80, 20, false],
    ]);
  });

  it('US2-2 피킹한 LOT 은 LOT 마다 한 덩이(여러 위치면 위치를 잇고 수량을 더한다)', () => {
    const C1 = line({
      pickingLineId: 9,
      lotId: 103,
      lotNo: 'ML-C',
      locationCode: 'L1-05',
      pickedQty: 50,
      plannedQty: 50,
      recommended: false,
      pickSequenceRank: null,
    });
    const C2 = { ...C1, pickingLineId: 10, locationCode: 'L2-02', pickedQty: 30, plannedQty: 30 };
    const lots = pickedLotsOf([{ ...A, pickedQty: 100 }, B, C1, C2]);

    expect(lots).toEqual([
      expect.objectContaining({
        lotId: 101,
        lotNo: 'ML-A',
        locations: 'L1-03',
        qty: 100,
      }),
      expect.objectContaining({
        lotId: 103,
        lotNo: 'ML-C',
        locations: 'L1-05 · L2-02',
        qty: 80,
      }),
    ]);
  });

  it('위치 안내는 서버 locations 그대로, 다 피킹한 자재는 안내하지 않는다 · 다음 위치는 첫 위치', () => {
    const LOC = [
      { locationId: 7, locationCode: 'L1-03', locationAlias: null, qty: 100 },
      { locationId: 8, locationCode: 'L2-01', locationAlias: null, qty: 60 },
    ];
    expect(itemRowsOf([item({ locations: LOC }), PAD]).map((row) => row.locations)).toEqual([
      LOC,
      [],
    ]);
    expect(itemRowsOf([item({ fullyPicked: true, locations: LOC })])[0]?.locations).toEqual([]);
    expect(nextLocationOf([item({ locations: LOC }), PAD], 10)?.locationCode).toBe('L1-03');
    expect(nextLocationOf([item({ locations: LOC }), PAD], 20)).toBeUndefined();
  });

  it('최소 이동은 피킹한 양 + 위치 안내 양(LOT 통째), 잔량은 위치 안내 양', () => {
    const FIRST = { locationId: 7, locationCode: 'L1-03', locationAlias: null, qty: 100 };
    const SECOND = { locationId: 8, locationCode: 'L2-01', locationAlias: null, qty: 60 };
    const LOC = [FIRST, SECOND];
    expect(
      itemRowsOf([
        item({ pickedQty: 0, locations: LOC }),
        item({ itemId: 30, pickedQty: 100, locations: [SECOND] }),
        item({ itemId: 40, pickedQty: 180, fullyPicked: true, locations: LOC }),
      ]).map((row) => [row.minimumMove, row.moveLeft]),
    ).toEqual([
      [160, 160],
      [160, 60],
      [180, 0],
    ]);
  });

  it('#469 피킹할 LOT 없음은 서버 값 그대로', () => {
    expect(
      itemRowsOf([item({ fullyPicked: true, noLotLeft: true })]).map((row) => [
        row.fullyPicked,
        row.noLotLeft,
      ]),
    ).toEqual([[true, true]]);
  });

  it('수량은 천 단위 쉼표와 단위', () => {
    expect(qtyText(1000, 'EA')).toBe('1,000 EA');
    expect(qtyText(12.5)).toBe('12.5');
  });
});

describe('M-01-16 작업 카드 완료 수', () => {
  it('다 피킹한 자재만 센다 — 집을 LOT 이 없는 자재는 fullyPicked 가 참이어도 완료가 아니다', () => {
    expect(pickedItemCountOf([item(), PAD])).toBe(0);
    expect(pickedItemCountOf([item({ fullyPicked: true }), PAD])).toBe(1);
    expect(pickedItemCountOf([item({ fullyPicked: true, noLotLeft: true })])).toBe(0);
    expect(
      pickedItemCountOf([
        item({ fullyPicked: true }),
        { ...PAD, fullyPicked: true, noLotLeft: true },
      ]),
    ).toBe(1);
  });
});

describe('M-01-16 출고 완료 단추 상태', () => {
  it('US3-1 · US3-2 · US3-3 피킹 0건 / 피킹 완료 / 덜 집음 — 어느 것이든 누를 수 있다', () => {
    expect(completeStateOf([A, B], [item(), PAD])).toBe('unpicked');
    expect(
      completeStateOf(
        [
          { ...A, pickedQty: 100 },
          { ...S1, pickedQty: 40 },
        ],
        [item({ fullyPicked: true }), { ...PAD, fullyPicked: true }],
      ),
    ).toBe('allPicked');
    expect(completeStateOf([{ ...A, pickedQty: 100 }], [item(), PAD])).toBe('partial');
  });

  it('US3-5 피킹한 LOT 을 모두 취소하면 피킹 0건으로 돌아간다', () => {
    expect(completeStateOf([A, B], [item(), PAD])).toBe('unpicked');
  });
});

describe('M-01-16 스캔 거절 문구', () => {
  const reject = (code: string, meta?: Record<string, string>, status = 409) =>
    pickRejectionText(
      wholeLotFailureOf(
        conflict(
          status,
          status === 409
            ? {
                conflictCause: 'user',
                code,
                message: `서버 ${code}`,
                ...(meta === undefined ? {} : { meta }),
              }
            : { errors: [{ scope: 'field', field: 'lotNo', code, message: `서버 ${code}` }] },
        ),
      ),
    );

  it('US2-3 · US2-4 · US2-5 코드마다 단말 언어 문구', () => {
    expect(reject('NO_REMAINING_NEED')).toBe(t.reject.noRemainingNeed);
    expect(reject('ITEM_NOT_REQUIRED')).toBe(t.reject.itemNotRequired);
    expect(reject('NOT_IN_WAREHOUSE')).toBe(t.reject.notInWarehouse);
    expect(reject('LOT_NOT_PICKABLE', { reasonCode: 'HELD' })).toBe(
      t.reject.lotNotPickableWhy('보류'),
    );
    expect(reject('LOT_NOT_PICKABLE')).toBe(t.reject.lotNotPickable);
    expect(
      reject('LOT_PICKED_ELSEWHERE', { pickingOrderNo: 'PK-46', issueRequestNo: 'MIR-9' }),
    ).toBe(t.reject.lotPickedElsewhereAt('MIR-9'));
    expect(reject('STATE_LOCKED')).toBe(t.reject.stateLocked);
  });

  it('#2668 이 창고에 없는 LOT 은 서버가 알려 준 실제 이유로 안내한다', () => {
    expect(
      reject('NOT_IN_WAREHOUSE', {
        whereCode: 'ISSUED',
        goodsIssueNo: 'GI-20261223-0006',
        pickingOrderNo: 'PK-20261223-0006',
      }),
    ).toBe(t.reject.alreadyIssued('PK-20261223-0006'));
    expect(reject('NOT_IN_WAREHOUSE', { whereCode: 'ISSUED', goodsIssueNo: 'GI-1' })).toBe(
      t.reject.alreadyIssued('GI-1'),
    );
    expect(reject('NOT_IN_WAREHOUSE', { whereCode: 'ISSUED' })).toBe(t.reject.alreadyIssuedPlain);
    expect(
      reject('NOT_IN_WAREHOUSE', {
        whereCode: 'OTHER_WAREHOUSE',
        warehouseCode: 'WH32',
        warehouseName: 'SUBSIDIARY MAT WH',
      }),
    ).toBe(t.reject.inOtherWarehouse('SUBSIDIARY MAT WH (WH32)'));
    expect(
      reject('NOT_IN_WAREHOUSE', { whereCode: 'OTHER_WAREHOUSE', warehouseCode: 'WH32' }),
    ).toBe(t.reject.inOtherWarehouse('WH32'));
    expect(reject('NOT_IN_WAREHOUSE', { whereCode: 'NO_STOCK' })).toBe(t.reject.notInWarehouse);
    expect(reject('NOT_IN_WAREHOUSE', { whereCode: 'SOMETHING_NEW' })).toBe(
      t.reject.notInWarehouse,
    );
  });

  it('코드가 본문 머리에 와도 읽는다 · 400 은 보낸 문구(없는 LOT · 재고 차원 둘 이상)', () => {
    expect(
      pickRejectionText(
        wholeLotFailureOf(conflict(409, { code: 'NO_REMAINING_NEED', message: 'x' })),
      ),
    ).toBe(t.reject.noRemainingNeed);
    expect(reject('INVALID', undefined, 400)).toBe('서버 INVALID');
    expect(pickRejectionText(wholeLotFailureOf(conflict(400, {})))).toBe(t.reject.lotNotFound);
  });
});

describe('M-01-16 출고 완료 실패', () => {
  const preview: Preview = {
    mode: 'UNPICKED',
    token: 't2',
    lots: [],
    items: [],
    blockers: [],
  };

  it('US3-6 · US3-3 · FR-015 · FR-016 · US3-1 코드로 가른다', () => {
    expect(
      completionFailureOf(
        wholeLotFailureOf(conflict(409, { code: 'COMPLETION_CHANGED', preview })),
      ),
    ).toEqual({ kind: 'changed', preview });
    expect(
      completionFailureOf(
        wholeLotFailureOf(
          conflict(409, {
            code: 'PICKING_INCOMPLETE',
            blockers: [{ code: 'PICKING_INCOMPLETE', itemId: 10, remainingQty: 50 }],
          }),
        ),
      ),
    ).toEqual({
      kind: 'incomplete',
      blockers: [{ code: 'PICKING_INCOMPLETE', itemId: 10, remainingQty: 50 }],
    });
    expect(
      completionFailureOf(
        wholeLotFailureOf(
          conflict(409, {
            conflictCause: 'user',
            code: 'LOT_HELD',
            message: 'x',
            blockers: [{ code: 'LOT_HELD', lotNo: 'ML-C' }],
          }),
        ),
      ),
    ).toEqual({ kind: 'held', blockers: [{ code: 'LOT_HELD', lotNo: 'ML-C' }] });
    expect(
      completionFailureOf(
        wholeLotFailureOf(
          conflict(409, {
            code: 'ALREADY_COMPLETED',
            meta: { completedByName: '2041', completedAt: '2026-12-02T03:42:00Z' },
          }),
        ),
      ),
    ).toEqual({ kind: 'already', completedByName: '2041', completedAt: '2026-12-02T03:42:00Z' });
    expect(
      completionFailureOf(
        wholeLotFailureOf(
          conflict(422, {
            errors: [{ scope: 'screen', code: 'UNPICKED_CONFIRM_REQUIRED', message: 'x' }],
          }),
        ),
      ),
    ).toEqual({ kind: 'confirmRequired' });
    expect(
      completionFailureOf(
        wholeLotFailureOf(
          conflict(409, {
            conflictCause: 'user',
            code: 'STATE_LOCKED',
            message: '출고할 LOT 이 없습니다',
          }),
        ),
      ),
    ).toEqual({ kind: 'locked', message: '출고할 LOT 이 없습니다' });
    expect(
      completionFailureOf(wholeLotFailureOf(new ApiRequestError({ kind: 'network' }))),
    ).toEqual({ kind: 'offline' });
  });

  it('US3-6 바뀐 목록에서 빠진 LOT', () => {
    const lot = (lotNo: string) => ({
      lotId: 1,
      lotNo,
      itemId: 10,
      itemCode: 'RM-1020',
      itemName: '커버',
      locationId: 1,
      locationCode: 'L1',
      qty: 100,
      uomCode: 'EA',
      recommended: true,
    });
    expect(
      droppedLotsOf(
        { ...preview, lots: [lot('ML-A'), lot('ML-B')] },
        { ...preview, lots: [lot('ML-A'), lot('ML-D')] },
      ),
    ).toEqual(['ML-B']);
  });

  it('피킹 0건 알림의 LOT 목록은 자재마다 묶고 요청 · 출고 · 초과 · 부족을 함께 둔다', () => {
    const lot = (lotNo: string, itemId: number, qty: number) => ({
      lotId: qty,
      lotNo,
      itemId,
      itemCode: `I-${String(itemId)}`,
      itemName: `자재 ${String(itemId)}`,
      locationId: 1,
      locationCode: 'L1',
      qty,
      uomCode: 'EA',
      recommended: true,
    });
    const groups = previewGroupsOf({
      ...preview,
      lots: [lot('ML-A', 10, 100), lot('SP-1', 20, 40), lot('ML-B', 10, 60)],
      items: [
        { itemId: 10, requestedQty: 150, issueQty: 160, excessQty: 10, shortageQty: 0 },
        { itemId: 20, requestedQty: 60, issueQty: 40, excessQty: 0, shortageQty: 20 },
      ],
    });

    expect(
      groups.map((group) => [
        group.itemCode,
        group.lots.map((each) => each.lotNo),
        group.requested,
        group.issued,
        group.excess,
        group.shortage,
      ]),
    ).toEqual([
      ['I-10', ['ML-A', 'ML-B'], 150, 160, 10, 0],
      ['I-20', ['SP-1'], 60, 40, 0, 20],
    ]);

    const none = previewGroupsOf(
      {
        ...preview,
        lots: [],
        items: [{ itemId: 10, requestedQty: 150, issueQty: 0, excessQty: 0, shortageQty: 150 }],
      },
      [item()],
    );
    expect(
      none.map((group) => [group.itemCode, group.itemName, group.uomCode, group.shortage]),
    ).toEqual([['RM-1020', '커버 플레이트', 'EA', 150]]);
  });
});

describe('M-01-16 목록 범위', () => {
  const types = new Map([
    [31, { name: '1라인 생산창고', typeCode: 'PRODUCTION' }],
    [32, { name: '2라인 생산창고', typeCode: 'PRODUCTION' }],
    [11, { name: '자재창고', typeCode: 'MATERIAL' }],
    [21, { name: '완제품창고', typeCode: 'PRODUCT' }],
  ]);
  const typeOf = (id: number) => types.get(id);

  it('FR-020a 기기 창고가 생산 창고면 그 창고만 · 연결이 없으면 전체 · 생산 창고가 아니면 안내', () => {
    expect(listScopeOf({ warehouseId: 31, warehouseName: '1라인 생산창고' }, typeOf)).toEqual({
      kind: 'device',
      warehouseId: 31,
      warehouseName: '1라인 생산창고',
    });
    expect(listScopeOf(null, typeOf)).toEqual({ kind: 'all' });
    expect(listScopeOf({ warehouseId: 11, warehouseName: '자재창고' }, typeOf)).toEqual({
      kind: 'notProduction',
      warehouseName: '자재창고',
    });
    expect(listScopeOf({ warehouseId: 21, warehouseName: '완제품창고' }, typeOf)).toEqual({
      kind: 'notProduction',
      warehouseName: '완제품창고',
    });
    expect(listScopeOf(undefined, typeOf)).toEqual({ kind: 'loading' });
    expect(listScopeOf({ warehouseId: 99, warehouseName: '?' }, () => undefined)).toEqual({
      kind: 'device',
      warehouseId: 99,
      warehouseName: '?',
    });
  });

  it('FR-020a 창고별로 묶는다(처음 나온 순서)', () => {
    const groups = groupOrdersByWarehouse(
      [order(), order({ pickingOrderId: 51, warehouseId: 32 }), order({ pickingOrderId: 46 })],
      (id) => types.get(id)?.name,
    );
    expect(
      groups.map((group) => [group.warehouseName, group.orders.map((each) => each.pickingOrderId)]),
    ).toEqual([
      ['1라인 생산창고', [45, 46]],
      ['2라인 생산창고', [51]],
    ]);
  });

  it('재고 없는 지시서는 창고 안에서 맨 아래로 내린다', () => {
    const groups = groupOrdersByWarehouse(
      [
        order({ stockAvailable: false }),
        order({ pickingOrderId: 46 }),
        order({ pickingOrderId: 47 }),
      ],
      () => undefined,
    );
    expect(groups[0]?.orders.map((each) => each.pickingOrderId)).toEqual([46, 47, 45]);
  });

  it('창고 안에서 출고일이 이른 지시서부터, 출고일이 없으면 뒤로 보낸다', () => {
    const groups = groupOrdersByWarehouse(
      [
        order({ pickingOrderId: 45, issueWorkDate: '2026-12-15' }),
        order({ pickingOrderId: 46, issueWorkDate: null }),
        order({ pickingOrderId: 47, issueWorkDate: '2026-12-09' }),
        order({ pickingOrderId: 48, issueWorkDate: '2026-12-01', stockAvailable: false }),
      ],
      () => undefined,
    );
    expect(groups[0]?.orders.map((each) => each.pickingOrderId)).toEqual([47, 45, 46, 48]);
  });
});

describe('M-01-16 오프라인', () => {
  it('FR-018 연결이 없거나 방금 보낸 것이 닿지 않았으면 막는다', () => {
    expect(isBlockedOffline(false, false)).toBe(true);
    expect(isBlockedOffline(true, true)).toBe(true);
    expect(isBlockedOffline(true, false)).toBe(false);
  });
});

describe('M-01-16 화면 CSS(실제 앱 확인)', () => {
  it('T-1 · R2-T-2 표 칸은 한 줄로 끊지 않고, 알림 시트 자재 머리는 줄바꿈해 넘치지 않는다', async () => {
    const { readFileSync } = await import('node:fs');
    const { dirname, join } = await import('node:path');
    const { fileURLToPath } = await import('node:url');
    const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'screen.css'), 'utf8');
    expect(css).toMatch(/\.pissue-table \{[^}]*table-layout: fixed/);
    expect(css).toMatch(/\.pissue-table td \{[^}]*white-space: nowrap/);
    expect(css).toMatch(
      /\.mobile-shell button\.pissue-sheet__group-head,[^{]*\{[^}]*white-space: normal[^}]*text-align: left/,
    );
    expect(css).toMatch(
      /\.pissue-sheet__group-name \{[^}]*min-width: 0[^}]*overflow-wrap: anywhere/,
    );
  });
});
