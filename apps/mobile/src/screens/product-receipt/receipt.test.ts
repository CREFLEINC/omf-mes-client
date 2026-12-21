import { describe, expect, it } from 'vitest';

import {
  ANYWHERE,
  CHECKING,
  MATCHED,
  NOT_ALLOWED,
  UNDESIGNATED,
  canSubmit,
  destinationOf,
  differsFromExpected,
  isStocked,
  lotLineOf,
  lotRefusalOf,
  managesLocations,
  putawayTaskIdsOf,
  qtyProblemOf,
  queuedForLotsOf,
  toPutawayDraft,
  toReceiptDraft,
  verdictOf,
  withLotLine,
  type DraftLine,
  type Location,
  type Warehouse,
} from './receipt';

const warehouse = (overrides: Partial<Warehouse> = {}): Warehouse => ({
  warehouseId: 1002,
  plantId: 1001,
  businessUnitId: 1001,
  warehouseCode: 'FG',
  warehouseName: '완제품창고',
  locationPrefix: 'K7PM',
  warehouseTypeCode: 'PRODUCT',
  isExternal: false,
  isDefect: false,
  isActive: true,
  replenishSourceWarehouseId: null,
  ...overrides,
});

const location = (overrides: Partial<Location> = {}): Location => ({
  locationId: 3101,
  warehouseId: 1002,
  locationCode: 'FG-A-02-01',
  locationName: 'A구역 02열 01단',
  aliasName: null,
  locationLevelCode: 'CELL',
  isLeaf: true,
  systemRoleCode: null,
  hasItemRestriction: false,
  itemRestricted: false,
  isActive: true,
  ...overrides,
});

const line = (overrides: Partial<DraftLine> = {}): DraftLine => ({
  key: 'lot-8201',
  itemId: 2101,
  lotId: 8201,
  uomId: 1001,
  goodQty: 500,
  receivableQty: null,
  expectedQty: 500,
  qty: '500',
  ...overrides,
});

describe('실물 수량 검사', () => {
  it('숫자가 아니면 막는다', () => {
    expect(qtyProblemOf(line({ qty: '오백' }))).toBe('notNumber');
  });

  it('음수를 막는다', () => {
    expect(qtyProblemOf(line({ qty: '-1' }))).toBe('negative');
  });

  it('0 을 막는다', () => {
    expect(qtyProblemOf(line({ qty: '0' }))).toBe('zero');
  });

  it('비어 있으면 막는다', () => {
    expect(qtyProblemOf(line({ qty: '' }))).toBe('zero');
  });

  it('양수면 통과한다', () => {
    expect(qtyProblemOf(line({ qty: '498' }))).toBeNull();
  });
});

describe('양품 실적과의 차이', () => {
  it('다르면 다르다고 본다', () => {
    expect(differsFromExpected(line({ qty: '498' }))).toBe(true);
  });

  it('같으면 다르지 않다', () => {
    expect(differsFromExpected(line({ qty: '500' }))).toBe(false);
  });

  it('안 적은 줄은 차이로 보지 않는다', () => {
    expect(differsFromExpected(line({ qty: '' }))).toBe(false);
  });

  it('차이가 있어도 완료할 수 있다', () => {
    expect(
      canSubmit({
        warehouse: warehouse(),
        managed: true,
        destination: location(),
        lines: [line({ qty: '498' })],
        hasWorker: true,
        plantId: 1001,
        queuedForLots: 0,
        verdict: MATCHED,
        stocked: new Map(),
      }),
    ).toBe(true);
  });
});

describe('위치 나눔', () => {
  const whole = location({
    locationId: 3199,
    locationCode: 'SYS-WHOLE',
    systemRoleCode: 'WAREHOUSE_WHOLE',
  });

  it('사람이 만든 켜진 위치가 있으면 나눈 창고다', () => {
    expect(managesLocations([whole, location()])).toBe(true);
  });

  it('서버가 둔 위치뿐이거나 사람이 만든 위치가 꺼져 있으면 나누지 않은 창고다', () => {
    expect(managesLocations([whole])).toBe(false);
    expect(managesLocations([whole, location({ isActive: false })])).toBe(false);
  });
});

describe('목적지 위치', () => {
  const rack = location();
  const whole = location({
    locationId: 3199,
    locationCode: 'SYS-WHOLE',
    systemRoleCode: 'WAREHOUSE_WHOLE',
  });

  it('나눈 창고면 스캔한 자리다', () => {
    expect(destinationOf(warehouse(), rack, [rack, whole])?.locationId).toBe(3101);
  });

  it('나눈 창고인데 아직 안 스캔했으면 목적지가 없다', () => {
    expect(destinationOf(warehouse(), null, [rack, whole])).toBeNull();
  });

  it('나누지 않은 창고면 「창고 전체」다', () => {
    expect(destinationOf(warehouse(), null, [whole])?.locationId).toBe(3199);
  });

  it('「창고 전체」가 없으면 지어내지 않는다', () => {
    expect(destinationOf(warehouse(), null, [])).toBeNull();
  });
});

describe('완료 가능 여부', () => {
  const lines = [line()];

  it('창고를 안 선택하면 완료할 수 없다', () => {
    expect(
      canSubmit({
        warehouse: null,
        managed: true,
        destination: location(),
        lines: lines,
        hasWorker: true,
        plantId: 1001,
        queuedForLots: 0,
        verdict: MATCHED,
        stocked: new Map(),
      }),
    ).toBe(false);
  });

  it('목적지가 없으면 완료할 수 없다', () => {
    expect(
      canSubmit({
        warehouse: warehouse(),
        managed: true,
        destination: null,
        lines: lines,
        hasWorker: true,
        plantId: 1001,
        queuedForLots: 0,
        verdict: MATCHED,
        stocked: new Map(),
      }),
    ).toBe(false);
  });

  it('사번이 없으면 완료할 수 없다', () => {
    expect(
      canSubmit({
        warehouse: warehouse(),
        managed: true,
        destination: location(),
        lines: lines,
        hasWorker: false,
        plantId: 1001,
        queuedForLots: 0,
        verdict: MATCHED,
        stocked: new Map(),
      }),
    ).toBe(false);
  });

  it('단말 공장을 모르면 완료할 수 없다', () => {
    expect(
      canSubmit({
        warehouse: warehouse(),
        managed: true,
        destination: location(),
        lines: lines,
        hasWorker: true,
        plantId: null,
        queuedForLots: 0,
        verdict: MATCHED,
        stocked: new Map(),
      }),
    ).toBe(false);
  });

  it('담긴 것이 없으면 완료할 수 없다', () => {
    expect(
      canSubmit({
        warehouse: warehouse(),
        managed: true,
        destination: location(),
        lines: [],
        hasWorker: true,
        plantId: 1001,
        queuedForLots: 0,
        verdict: MATCHED,
        stocked: new Map(),
      }),
    ).toBe(false);
  });

  it('수량이 잘못된 줄이 있으면 완료할 수 없다', () => {
    expect(
      canSubmit({
        warehouse: warehouse(),
        managed: true,
        destination: location(),
        lines: [line({ qty: '0' })],
        hasWorker: true,
        plantId: 1001,
        queuedForLots: 0,
        verdict: MATCHED,
        stocked: new Map(),
      }),
    ).toBe(false);
  });

  it('큐에 이 LOT 의 입고가 담겨 있으면 완료할 수 없다', () => {
    expect(
      canSubmit({
        warehouse: warehouse(),
        managed: true,
        destination: location(),
        lines: lines,
        hasWorker: true,
        plantId: 1001,
        queuedForLots: 1,
        verdict: MATCHED,
        stocked: new Map(),
      }),
    ).toBe(false);
  });

  it('다 서면 완료한다', () => {
    expect(
      canSubmit({
        warehouse: warehouse(),
        managed: true,
        destination: location(),
        lines: lines,
        hasWorker: true,
        plantId: 1001,
        queuedForLots: 0,
        verdict: MATCHED,
        stocked: new Map(),
      }),
    ).toBe(true);
  });
});

describe('큐에 담긴 LOT', () => {
  const entries = [{ body: { lines: [{ lotId: 8201 }, { lotId: 8202 }] } }, { body: {} }, {}];

  it('같은 LOT 이 담겨 있으면 센다', () => {
    expect(queuedForLotsOf(entries, [8202])).toBe(1);
  });

  it('다른 LOT 은 세지 않는다', () => {
    expect(queuedForLotsOf(entries, [8299])).toBe(0);
  });
});

describe('보낼 것', () => {
  const now = new Date('2026-09-07T09:12:00+09:00');

  it('제품 입고로 보낸다', () => {
    const draft = toReceiptDraft(warehouse(), location(), [line()], 1001, now, '100028');
    const body = draft.body as { receiptTypeCode: string; warehouseId: number; plantId: number };

    expect(draft.method).toBe('POST');
    expect(draft.path).toBe('/logistics/goods-receipts');
    expect(body.receiptTypeCode).toBe('PRODUCT');
    expect(body.warehouseId).toBe(1002);
    expect(body.plantId).toBe(1001);
  });

  it('원천 문서 두 칸을 함께 비운다', () => {
    const draft = toReceiptDraft(warehouse(), location(), [line()], 1001, now, '100028');
    const body = draft.body as {
      sourceDocumentTypeCode?: string | null;
      sourceDocumentId?: number | null;
    };

    expect(body.sourceDocumentTypeCode).toBeUndefined();
    expect(body.sourceDocumentId).toBeUndefined();
  });

  it('단말 시각과 업무 기준일을 싣는다', () => {
    const draft = toReceiptDraft(warehouse(), location(), [line()], 1001, now, '100028');
    const body = draft.body as { receiptDatetime: string; businessDate: string };

    expect(body.receiptDatetime).toBe(now.toISOString());
    expect(body.businessDate).toBe('2026-09-07');
  });

  it('실물 수량을 라인에 싣는다', () => {
    const draft = toReceiptDraft(
      warehouse(),
      location(),
      [line({ qty: '498' })],
      1001,
      now,
      '100028',
    );
    const body = draft.body as {
      lines: { receiptQty: number; lotId: number; destinationLocationId: number }[];
    };

    expect(body.lines[0]?.receiptQty).toBe(498);
    expect(body.lines[0]?.lotId).toBe(8201);
    expect(body.lines[0]?.destinationLocationId).toBe(3101);
  });

  it('품질 · 재고 상태는 싣지 않는다', () => {
    const draft = toReceiptDraft(warehouse(), location(), [line()], 1001, now, '100028');
    const body = draft.body as { lines: Record<string, unknown>[] };

    expect(body.lines[0]).not.toHaveProperty('qualityStatusCode');
    expect(body.lines[0]).not.toHaveProperty('inventoryStatusCode');
  });

  it('적치 완료는 실제 위치를 싣는다', () => {
    const draft = toPutawayDraft(7701, location(), now, '100028');
    const body = draft.body as { actualLocationId: number };

    expect(draft.path).toBe('/logistics/putaway-tasks/7701:complete');
    expect(body.actualLocationId).toBe(3101);
  });

  it('확인 표식을 싣지 않는다', () => {
    expect(toPutawayDraft(7701, location(), now, '100028').body).not.toHaveProperty(
      'confirmedNoRule',
    );
  });
});

describe('위치의 보관 품목', () => {
  it('보관 품목이면 받는다', () => {
    expect(verdictOf([2003], [2003])).toBe(MATCHED);
  });

  it('FR-017b·T058 하나라도 보관 품목이 아니면 옵션이 꺼진 위치는 확인, 켠 위치는 막는다', () => {
    expect(verdictOf([2003], [2003, 2004])).toBe(UNDESIGNATED);
    expect(verdictOf([2003], [2003, 2004], true)).toBe(NOT_ALLOWED);
  });

  it('보관 품목을 정하지 않은 위치는 어디든 받는다', () => {
    expect(verdictOf([], [2003])).toBe(ANYWHERE);
  });

  it('묻는 중이면 아직 판정하지 않는다', () => {
    expect(verdictOf(undefined, [2003])).toBe(CHECKING);
  });

  it('묻는 중이거나 다른 품목 전용이면 완료할 수 없다', () => {
    const base = {
      warehouse: warehouse(),
      managed: true,
      destination: location(),
      lines: [line()],
      hasWorker: true,
      plantId: 1001,
      queuedForLots: 0,
      stocked: new Map(),
    };

    expect(canSubmit({ ...base, verdict: CHECKING })).toBe(false);
    expect(canSubmit({ ...base, verdict: NOT_ALLOWED })).toBe(false);
    expect(canSubmit({ ...base, verdict: NOT_ALLOWED, confirmedOutside: true })).toBe(false);
    expect(canSubmit({ ...base, verdict: UNDESIGNATED })).toBe(false);
    expect(canSubmit({ ...base, verdict: UNDESIGNATED, confirmedOutside: true })).toBe(true);
    expect(canSubmit({ ...base, verdict: ANYWHERE })).toBe(true);
  });
});

describe('입고 응답의 적치 지시', () => {
  it('라인마다 실린 식별자를 모은다', () => {
    const response = { lines: [{ putawayTaskId: 7701 }, { putawayTaskId: 7702 }] };

    expect(putawayTaskIdsOf(response)).toEqual([7701, 7702]);
  });

  it('없는 라인은 건너뛴다', () => {
    const response = { lines: [{ putawayTaskId: null }, { putawayTaskId: 7702 }] };

    expect(putawayTaskIdsOf(response)).toEqual([7702]);
  });

  it('응답이 없으면 빈 목록이다', () => {
    expect(putawayTaskIdsOf(undefined)).toEqual([]);
  });
});

describe('생산 LOT 라벨 입고 (omf-all-around#293)', () => {
  const lot = {
    lotId: 8201,
    itemId: 2101,
    uomId: 1001,
    lotTypeCode: 'PRODUCTION',
    lifecycleStatusCode: 'ACTIVE',
    completedAt: '2026-11-17T09:00:00+07:00',
    progress: {
      goodQty: 480,
      achievementRate: 0.96,
      varianceQty: -20,
      completionJudgmentCode: 'UNDER' as const,
    },
  };

  it('양품이 있는 생산 LOT 은 생산 완료 전이어도 받는다', () => {
    expect(lotRefusalOf(lot)).toBeNull();
    expect(lotRefusalOf({ ...lot, lotTypeCode: 'PRODUCT' })).toBeNull();
  });

  it('US1-3 공정 반제품 LOT 은 양품이 있어도 받지 않는다 — 까닭은 반제품(피처 016)', () => {
    expect(lotRefusalOf({ ...lot, lotTypeCode: 'WIP' })).toBe('semiFinished');
  });

  it('자재 LOT · 폐번 · 양품 0 은 받지 않는다', () => {
    expect(lotRefusalOf({ ...lot, lotTypeCode: 'MATERIAL' })).toBe('notProduct');
    expect(lotRefusalOf({ ...lot, lifecycleStatusCode: 'VOIDED' })).toBe('voided');
    expect(lotRefusalOf({ ...lot, progress: { ...lot.progress, goodQty: 0 } })).toBe('noGood');
    expect(lotRefusalOf({ ...lot, progress: undefined })).toBe('noGood');
  });

  it('수량은 양품 실적으로 채운다', () => {
    expect(lotLineOf(lot)).toEqual({
      key: 'lot-8201',
      itemId: 2101,
      lotId: 8201,
      uomId: 1001,
      goodQty: 480,
      receivableQty: null,
      expectedQty: 480,
      qty: '480',
    });
  });

  it('서버가 입고 가능 수량을 주면 그 양으로 채운다', () => {
    const partly = { ...lot, progress: { ...lot.progress, receivableQty: 5, receivedQty: 475 } };

    expect(lotLineOf(partly)).toEqual(
      expect.objectContaining({ goodQty: 480, receivableQty: 5, expectedQty: 5, qty: '5' }),
    );
    expect(lotRefusalOf(partly)).toBeNull();
  });

  it('입고 가능 수량이 0 이면 이미 입고한 LOT 으로 거절한다', () => {
    const done = { ...lot, progress: { ...lot.progress, receivableQty: 0, receivedQty: 480 } };

    expect(lotRefusalOf(done)).toBe('stocked');
  });

  it('입고를 다 하지 않았는데 입고 가능 수량이 0 이면 남은 수량이 없다고 거절한다', () => {
    const drained = { ...lot, progress: { ...lot.progress, receivableQty: 0, receivedQty: 100 } };

    expect(lotRefusalOf(drained)).toBe('nothingLeft');
  });

  it('양품이 없으면 입고 가능 수량보다 먼저 실적 없음으로 거절한다', () => {
    const empty = {
      ...lot,
      progress: { ...lot.progress, goodQty: 0, receivableQty: 0, receivedQty: 0 },
    };

    expect(lotRefusalOf(empty)).toBe('noGood');
  });

  it('LOT 줄은 이어 붙이고 같은 LOT 은 한 번만', () => {
    const first = lotLineOf(lot);
    const second = lotLineOf({ ...lot, lotId: 8202 });

    expect(withLotLine([], first)).toEqual([first]);
    expect(withLotLine([first], second)).toEqual([first, second]);
    expect(withLotLine([first, second], first)).toEqual([first, second]);
  });
});

describe('isStocked', () => {
  const inProcess = new Set([51]);

  it('재공창고에만 잔액이 있는 LOT 은 아직 입고 전이다', () => {
    expect(isStocked([{ warehouseId: 51, onHandQty: 250 }], inProcess)).toBe(false);
  });

  it('재공에 남은 양이 있으면 창고에 일부 넣었어도 나머지를 입고할 수 있다', () => {
    expect(
      isStocked(
        [
          { warehouseId: 20, onHandQty: 100 },
          { warehouseId: 51, onHandQty: 150 },
        ],
        inProcess,
      ),
    ).toBe(false);
  });

  it('재공 밖에만 잔액이 있으면 이미 입고한 LOT 이다', () => {
    expect(isStocked([{ warehouseId: 20, onHandQty: 250 }], inProcess)).toBe(true);
  });

  it('재공 잔액이 0 이면 재공에 남은 것이 없다', () => {
    expect(
      isStocked(
        [
          { warehouseId: 51, onHandQty: 0 },
          { warehouseId: 20, onHandQty: 250 },
        ],
        inProcess,
      ),
    ).toBe(true);
  });

  it('잔액이 없으면 입고 전이다', () => {
    expect(isStocked([], inProcess)).toBe(false);
  });
});
