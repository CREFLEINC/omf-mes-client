import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import { ApiRequestError } from '../../patterns/request';
import {
  completeStateOf,
  completionFailureOf,
  droppedLotsOf,
  fifoWarningOf,
  groupOrdersByWarehouse,
  isBlockedOffline,
  itemRowsOf,
  listScopeOf,
  pickedItemCountOf,
  pickedLotsOf,
  pickRejectionText,
  previewGroupsOf,
  qtyText,
  recommendedLotsOf,
  WholeLotRequestError,
  wholeLotFailureOf,
  type PickingLine,
  type PickingOrder,
  type Preview,
  type WholeLotItem,
} from './model';

/*
 * M-01-16 생산창고 출고 — 화면이 서버 응답을 읽어 그리는 값(피처 021 T030). 합성값만 쓴다.
 * 예시는 시안과 같다: 커버 플레이트 요청 150 · 추천 A 100 · B 100, 실리콘 패드 요청 60 · 추천 40 · 40.
 */

const t = messages.productionIssue;

const line = (overrides: Partial<PickingLine> = {}): PickingLine => ({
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

  it('US2-2 피킹한 LOT 은 LOT 마다 한 덩이(여러 위치면 위치를 잇고 수량을 더한다), 추천 외 표시', () => {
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
        outside: false,
      }),
      expect.objectContaining({
        lotId: 103,
        lotNo: 'ML-C',
        locations: 'L1-05 · L2-02',
        qty: 80,
        outside: true,
      }),
    ]);
  });

  it('추천 LOT 은 피킹하지 않은 추천 줄만 품목 순 · 순위 순, 다 피킹한 자재의 추천 LOT 은 숨긴다', () => {
    const lots = recommendedLotsOf(
      [S2, B, { ...A, pickedQty: 100 }, S1],
      [item({ fullyPicked: false }), PAD],
    );
    expect(lots.map((lot) => [lot.lotNo, lot.rank])).toEqual([
      ['ML-B', 2],
      ['SP-1', 1],
      ['SP-2', 2],
    ]);

    expect(
      recommendedLotsOf([B, S1], [item({ fullyPicked: true }), PAD]).map((lot) => lot.lotNo),
    ).toEqual(['SP-1']);
  });

  it('#469 피킹할 LOT 없음은 서버 값 그대로 · 지금 피킹할 수 없는 추천 LOT(pickable 거짓)은 추천 목록에서 숨긴다', () => {
    expect(
      itemRowsOf([item({ fullyPicked: true, noLotLeft: true })]).map((row) => [
        row.fullyPicked,
        row.noLotLeft,
      ]),
    ).toEqual([[true, true]]);
    expect(
      recommendedLotsOf([{ ...B, pickable: false }, S1], [item(), PAD]).map((lot) => lot.lotNo),
    ).toEqual(['SP-1']);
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
          /* 서버 봉투 — 409 는 PickingConflictResponse(코드가 머리에), 400 · 422 는 errors[0]. */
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
    expect(reject('LOT_PICKED_ELSEWHERE', { pickingOrderNo: 'PK-46' })).toBe(
      t.reject.lotPickedElsewhereAt('PK-46'),
    );
    expect(reject('STATE_LOCKED')).toBe(t.reject.stateLocked);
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

describe('M-01-16 선출 순서 경고', () => {
  it('FR-010 피킹한 추천 LOT 보다 순위가 앞선 추천 LOT 이 남아 있으면 그 LOT 을 알린다(막지 않음)', () => {
    expect(fifoWarningOf([S1, { ...S2, pickedQty: 40 }], 'SP-2')).toBe('SP-1');
    expect(fifoWarningOf([{ ...S1, pickedQty: 40 }, S2], 'SP-1')).toBeNull();
    /* 추천 외 LOT 은 「추천 LOT 외」 표시로 알린다 — 순서 경고는 추천 LOT 사이에서만. */
    expect(
      fifoWarningOf(
        [
          A,
          line({
            lotId: 103,
            lotNo: 'ML-C',
            recommended: false,
            pickedQty: 80,
            pickSequenceRank: null,
          }),
        ],
        'ML-C',
      ),
    ).toBeNull();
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

    /* #469 나갈 LOT 이 없는 자재(집을 LOT 없음)는 자재 요약에서 코드 · 이름을 잇는다 — 없으면 번호로 보였다. */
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
    /* 자재 창고만이 아니다 — 생산 창고가 아니면 모두 막고, 어느 창고인지 싣는다(PDA 사용성 점검 2-3). */
    expect(listScopeOf({ warehouseId: 21, warehouseName: '완제품창고' }, typeOf)).toEqual({
      kind: 'notProduction',
      warehouseName: '완제품창고',
    });
    expect(listScopeOf(undefined, typeOf)).toEqual({ kind: 'loading' });
    /* 창고 마스터를 못 읽으면 기기 창고로 좁혀 보인다 — 막지 않는다. */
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
    /* T-1 자재 · LOT 표(PDA 최근 화면 정돈 2026-12-10)는 고정 칸 · 한 줄 — 숫자가 글자 단위로 끊기지 않는다. */
    expect(css).toMatch(/\.pissue-table \{[^}]*table-layout: fixed/);
    expect(css).toMatch(/\.pissue-table td \{[^}]*white-space: nowrap/);
    /* R2-T-2 셸 단추 nowrap 을 더 높은 특이도로 되돌린다. */
    expect(css).toMatch(
      /\.mobile-shell button\.pissue-sheet__group-head,[^{]*\{[^}]*white-space: normal[^}]*text-align: left/,
    );
    expect(css).toMatch(
      /\.pissue-sheet__group-name \{[^}]*min-width: 0[^}]*overflow-wrap: anywhere/,
    );
  });
});
