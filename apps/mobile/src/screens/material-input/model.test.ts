import { describe, expect, it } from 'vitest';

import {
  equipmentOptionsOf,
  filterOrders,
  inputQtyOf,
  isMoldCode,
  isShotCountExceeded,
  moldOfCode,
  needsMoldScan,
  itemOptionsOf,
  ordersAtEquipment,
  parseQty,
  planDayOf,
  refusalOf,
  scannedQtyOf,
  sessionOf,
  shortDay,
  splitOrders,
  toNeedRows,
  usedOnLot,
  type Consumption,
  type IssuedLot,
  type PendingIssue,
  type Requirement,
  type WorkOrder,
  type WorkSession,
} from './model';

const requirement = (overrides: Partial<Requirement> = {}): Requirement => ({
  itemId: 10,
  itemCode: 'RM-A',
  itemName: '자재 A',
  requiredQty: 100,
  uomId: 3,
  uomCode: 'KG',
  ...overrides,
});

const issued = (overrides: Partial<IssuedLot> = {}): IssuedLot =>
  ({
    lotId: 201,
    lotNo: 'A-LOT1',
    itemId: 10,
    itemCode: 'RM-A',
    itemName: '자재 A',
    lotTypeCode: 'MATERIAL',
    uomId: 3,
    uomCode: 'KG',
    issuedQty: 60,
    remainingQty: 60,
    ...overrides,
  }) as IssuedLot;

const pending = (overrides: Partial<PendingIssue> = {}): PendingIssue => ({
  materialIssueRequestId: 501,
  materialIssueRequestNo: 'MIR-1',
  statusCode: 'REGISTERED',
  issueWorkDate: null,
  itemId: 10,
  itemCode: 'RM-A',
  itemName: '자재 A',
  requestedQty: 40,
  issuedQty: 0,
  remainingQty: 40,
  uomId: 3,
  uomCode: 'KG',
  ...overrides,
});

const consumption = (overrides: Partial<Consumption> = {}): Consumption =>
  ({
    materialConsumptionId: 1,
    consumptionNo: 'MC-1',
    workOrderId: 36,
    itemId: 10,
    lotId: 201,
    consumptionTypeCode: 'NORMAL',
    inputQty: 60,
    uomId: 3,
    occurredAt: '2026-12-25T09:00:00+07:00',
    workerId: 1,
    terminalId: 1,
    statusCode: 'RECORDED',
    itemCode: 'RM-A',
    itemName: '자재 A',
    lotNo: 'A-LOT1',
    uomCode: 'KG',
    ...overrides,
  }) as Consumption;

const order = (overrides: Partial<WorkOrder> = {}): WorkOrder =>
  ({
    workOrderId: 36,
    workOrderNo: 'WO-36',
    statusCode: 'IN_PROGRESS',
    plannedEquipmentId: 7,
    ...overrides,
  }) as WorkOrder;

const session = (overrides: Partial<WorkSession> = {}): WorkSession =>
  ({
    workSessionId: 900,
    workOrderId: 36,
    sessionNo: 1,
    terminalId: 1,
    startedAt: '2026-12-25T08:00:00+07:00',
    statusCode: 'RUNNING',
    ...overrides,
  }) as WorkSession;

describe('투입할 자재', () => {
  it('부족분은 소요에서 투입한 양을 뺀 값이다', () => {
    const [row] = toNeedRows({
      requirements: [requirement()],
      issuedLots: [issued()],
      pendingIssues: [],
      consumptions: [consumption({ inputQty: 60 })],
    });

    expect(row).toMatchObject({ needQty: 100, usedQty: 60, shortQty: 40, state: 'open' });
  });

  it('소요만큼 투입하면 완료이고 넘게 투입해도 부족분은 0 이다', () => {
    const [row] = toNeedRows({
      requirements: [requirement({ requiredQty: 50 })],
      issuedLots: [issued()],
      pendingIssues: [],
      consumptions: [consumption({ inputQty: 60 })],
    });

    expect(row).toMatchObject({ shortQty: 0, state: 'done' });
  });

  it('소요를 모르면 출고된 양을 기준으로 삼는다', () => {
    const [row] = toNeedRows({
      requirements: [requirement({ requiredQty: null })],
      issuedLots: [issued({ remainingQty: 60 }), issued({ lotId: 202, remainingQty: 20 })],
      pendingIssues: [],
      consumptions: [consumption({ inputQty: 60 })],
    });

    expect(row).toMatchObject({ needQty: 80, shortQty: 20, state: 'open' });
  });

  it('투입할 LOT 이 없고 출고가 남아 있으면 출고 대기다', () => {
    const [row] = toNeedRows({
      requirements: [requirement()],
      issuedLots: [issued({ remainingQty: 60 })],
      pendingIssues: [pending()],
      consumptions: [consumption({ inputQty: 60 })],
    });

    expect(row?.state).toBe('waiting');
  });

  it('출고가 남아 있어도 투입할 LOT 이 있으면 출고 대기가 아니다', () => {
    const [row] = toNeedRows({
      requirements: [requirement()],
      issuedLots: [issued({ remainingQty: 60 })],
      pendingIssues: [pending()],
      consumptions: [],
    });

    expect(row?.state).toBe('open');
  });

  it('투입할 자재, 출고 대기, 완료 순서로 놓는다', () => {
    const rows = toNeedRows({
      requirements: [
        requirement({ itemId: 1, itemCode: 'DONE', requiredQty: 10 }),
        requirement({ itemId: 2, itemCode: 'WAIT', requiredQty: 10 }),
        requirement({ itemId: 3, itemCode: 'OPEN', requiredQty: 10 }),
      ],
      issuedLots: [issued({ itemId: 3, lotId: 303, remainingQty: 10 })],
      pendingIssues: [pending({ itemId: 2 })],
      consumptions: [consumption({ itemId: 1, lotId: 101, inputQty: 10 })],
    });

    expect(rows.map((row) => row.itemCode)).toEqual(['OPEN', 'WAIT', 'DONE']);
  });

  it('자동으로 기록된 투입은 취소 대상에서 뺀다', () => {
    const [row] = toNeedRows({
      requirements: [requirement()],
      issuedLots: [],
      pendingIssues: [],
      consumptions: [
        consumption({ materialConsumptionId: 1, inputQty: 10 }),
        consumption({ materialConsumptionId: 2, inputQty: 5, consumptionTypeCode: 'BACKFLUSH' }),
        consumption({
          materialConsumptionId: 3,
          inputQty: 5,
          consumptionTypeCode: 'IN_PROCESS_AUTO',
        }),
      ],
    });

    expect(row?.usedQty).toBe(20);
    expect(row?.cancellable.map((one) => one.materialConsumptionId)).toEqual([1]);
  });
});

describe('스캔한 LOT 의 투입 수량', () => {
  it('남은 양에서 이미 투입한 양을 뺀다', () => {
    expect(inputQtyOf(50, 20)).toEqual({ kind: 'qty', qty: 30 });
  });

  it('남은 양을 다 투입했으면 다시 투입하지 않는다', () => {
    expect(inputQtyOf(50, 50)).toEqual({ kind: 'used' });
    expect(inputQtyOf(50, 60)).toEqual({ kind: 'used' });
  });

  it('남은 양을 모르면 수량을 입력받는다', () => {
    expect(inputQtyOf(null, 0)).toEqual({ kind: 'unknown' });
  });

  it('자재 LOT 은 판정이 준 남은 양에서 이미 투입한 양을 뺀다', () => {
    expect(scannedQtyOf({ lotTypeCode: 'MATERIAL' }, 50, 20)).toEqual({ kind: 'qty', qty: 30 });
    expect(scannedQtyOf({ lotTypeCode: 'MATERIAL' }, undefined, 0)).toEqual({ kind: 'unknown' });
  });

  it('반제품 LOT 은 남은 양을 그대로 쓰고 투입한 양을 다시 빼지 않는다', () => {
    const lot = { lotTypeCode: 'PRODUCTION', wipRemainingQty: 40 };

    expect(scannedQtyOf(lot, undefined, 15)).toEqual({ kind: 'qty', qty: 40 });
    expect(scannedQtyOf(lot, 30, 15)).toEqual({ kind: 'qty', qty: 30 });
    expect(scannedQtyOf({ lotTypeCode: 'PRODUCTION' }, undefined, 0)).toEqual({ kind: 'unknown' });
  });

  it('LOT 에 투입한 양은 그 LOT 기록만 더한다', () => {
    const consumptions = [
      consumption({ lotId: 201, inputQty: 0.1 }),
      consumption({ lotId: 201, inputQty: 0.2 }),
      consumption({ lotId: 202, inputQty: 5 }),
    ];

    expect(usedOnLot(consumptions, 201)).toBe(0.3);
  });

  it('입력한 수량은 0 보다 큰 수만 받는다', () => {
    expect(parseQty('12.5')).toBe(12.5);
    expect(parseQty('0')).toBeNull();
    expect(parseQty('')).toBeNull();
    expect(parseQty('1.')).toBeNull();
  });
});

describe('작업 중 W/O', () => {
  it('배포만 된 W/O 는 작업 시작 전으로 가른다', () => {
    const groups = splitOrders([
      order({ workOrderId: 1 }),
      order({ workOrderId: 2, statusCode: 'RELEASED' }),
    ]);

    expect(groups.started.map((each) => each.workOrderId)).toEqual([1]);
    expect(groups.notStarted.map((each) => each.workOrderId)).toEqual([2]);
  });

  it('설비로 W/O 를 좁힌다', () => {
    const found = ordersAtEquipment(
      [order({ workOrderId: 1 }), order({ workOrderId: 2, plannedEquipmentId: 8 })],
      8,
    );

    expect(found.map((each) => each.workOrderId)).toEqual([2]);
  });

  it('열린 작업이 하나면 그 작업에 투입을 잇는다', () => {
    expect(sessionOf([session()])).toEqual({
      workSessionId: 900,
      notStarted: false,
      moldConfirmed: false,
    });
  });

  it('열린 작업에 금형 확인 시각이 있으면 금형을 확인한 것으로 본다', () => {
    expect(
      sessionOf([session({ moldConfirmedAt: '2026-12-26T03:00:00.000Z' })]).moldConfirmed,
    ).toBe(true);
    expect(
      sessionOf([
        session({ endedAt: '2026-12-25T09:00:00+07:00', moldConfirmedAt: '2026-12-25T08:10:00Z' }),
      ]).moldConfirmed,
    ).toBe(false);
  });

  it('열린 작업이 여럿이면 작업을 잇지 않는다', () => {
    expect(sessionOf([session(), session({ workSessionId: 901 })])).toEqual({
      workSessionId: null,
      notStarted: false,
      moldConfirmed: false,
    });
  });

  it('열린 작업이 없으면 W/O 상태와 상관없이 투입을 막는다', () => {
    const closed = session({ endedAt: '2026-12-25T09:00:00+07:00' });

    expect(sessionOf([closed]).notStarted).toBe(true);
    expect(sessionOf([]).notStarted).toBe(true);
    expect(sessionOf([session()]).notStarted).toBe(false);
  });
});

describe('금형 스캔', () => {
  it('계획 금형이 앞 작업 금형과 다르면 스캔이 필요하다', () => {
    expect(needsMoldScan({ plannedMoldId: 2, previousMoldId: 3 })).toBe(true);
    expect(needsMoldScan({ plannedMoldId: 2, previousMoldId: null })).toBe(true);
    expect(needsMoldScan({ plannedMoldId: 2 })).toBe(true);
  });

  it('앞 작업 금형이 그대로거나 계획 금형이 없으면 스캔하지 않는다', () => {
    expect(needsMoldScan({ plannedMoldId: 2, previousMoldId: 2 })).toBe(false);
    expect(needsMoldScan({ plannedMoldId: null, previousMoldId: null })).toBe(false);
    expect(needsMoldScan({})).toBe(false);
  });

  it('금형 코드는 대소문자와 앞뒤 공백을 가리지 않고 견준다', () => {
    expect(isMoldCode({ moldCode: 'MD-02' }, ' md-02 ')).toBe(true);
    expect(isMoldCode({ moldCode: 'MD-02' }, 'MD-020')).toBe(false);
  });

  it('검색 결과에서 코드가 똑같은 금형만 고른다', () => {
    const molds = [{ moldCode: 'MD-020' }, { moldCode: 'MD-02' }];

    expect(moldOfCode(molds, 'MD-02')).toBe(molds[1]);
    expect(moldOfCode(molds, 'MD-0')).toBeNull();
  });

  it('남은 타수가 0 이하면 적정 타수를 넘은 금형이다', () => {
    expect(isShotCountExceeded({ availableShotCount: 0 })).toBe(true);
    expect(isShotCountExceeded({ availableShotCount: 10 })).toBe(false);
    expect(isShotCountExceeded({ availableShotCount: null })).toBe(false);
    expect(isShotCountExceeded({})).toBe(false);
  });
});

describe('W/O 목록 거르기', () => {
  const listed = [
    { workOrderId: 1, plannedEquipmentId: 7, itemId: 10, itemCode: 'FG-B', itemName: '나' },
    { workOrderId: 2, plannedEquipmentId: 7, itemId: 20, itemCode: 'FG-A', itemName: '가' },
    { workOrderId: 3, plannedEquipmentId: 8, itemId: 10, itemCode: 'FG-B', itemName: '나' },
    { workOrderId: 4, itemId: 30, itemCode: 'FG-C' },
  ] as WorkOrder[];
  const ids = (orders: WorkOrder[]) => orders.map((order) => order.workOrderId);

  it('고르지 않으면 모두 남긴다', () => {
    expect(ids(filterOrders(listed, { equipmentId: null, itemId: null }))).toEqual([1, 2, 3, 4]);
  });

  it('설비와 품목을 함께 고르면 둘 다 맞는 W/O 만 남긴다', () => {
    expect(ids(filterOrders(listed, { equipmentId: 7, itemId: null }))).toEqual([1, 2]);
    expect(ids(filterOrders(listed, { equipmentId: null, itemId: 10 }))).toEqual([1, 3]);
    expect(ids(filterOrders(listed, { equipmentId: 8, itemId: 10 }))).toEqual([3]);
    expect(ids(filterOrders(listed, { equipmentId: 8, itemId: 20 }))).toEqual([]);
  });

  it('설비 선택지는 목록에 있는 설비를 한 번씩만 이름 순서로 담는다', () => {
    const options = equipmentOptionsOf(
      listed,
      (order) => `설비 ${String(order.plannedEquipmentId)}`,
    );

    expect(options).toEqual([
      { id: 7, label: '설비 7' },
      { id: 8, label: '설비 8' },
    ]);
  });

  it('품목 선택지는 품목코드와 품목명을 붙여 코드 순서로 담는다', () => {
    expect(itemOptionsOf(listed)).toEqual([
      { id: 20, label: 'FG-A 가' },
      { id: 10, label: 'FG-B 나' },
      { id: 30, label: 'FG-C' },
    ]);
  });

  it('계획일은 서버가 준 날짜를 쓰고 없으면 계획 시작의 공장 날짜를 쓴다', () => {
    expect(planDayOf({ planDate: '2026-12-26', plannedStartAt: '2026-12-25T23:00:00Z' })).toBe(
      '2026-12-26',
    );
    expect(planDayOf({ plannedStartAt: '2026-12-25T23:00:00Z' })).toBe('2026-12-26');
    expect(planDayOf({})).toBeNull();
    expect(shortDay('2026-12-26')).toBe('12-26');
    expect(shortDay(null)).toBe('');
  });
});

describe('거절 사유', () => {
  it('서버가 알려 준 사유를 그대로 쓴다', () => {
    expect(
      refusalOf({
        kind: 'validation',
        errors: [{ scope: 'field', field: 'lotId', code: 'INVALID', message: '보류 중인 LOT' }],
      }),
    ).toBe('보류 중인 LOT');
    expect(refusalOf({ kind: 'http', status: 401, message: 'POP 에서만 쓸 수 있습니다' })).toBe(
      'POP 에서만 쓸 수 있습니다',
    );
  });

  it('사유가 없으면 화면 문구를 쓰도록 비운다', () => {
    expect(refusalOf({ kind: 'network' })).toBeNull();
    expect(refusalOf({ kind: 'http', status: 500 })).toBeNull();
  });
});
