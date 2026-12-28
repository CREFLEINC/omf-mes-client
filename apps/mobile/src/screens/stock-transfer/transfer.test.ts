import { describe, expect, it } from 'vitest';

import {
  DEFECT_RETURN,
  NORMAL,
  byDestinationOrder,
  arrivalGapsOf,
  arrivalInspectionCountOf,
  arrivalModeOf,
  arrivedLinesOf,
  canArrive,
  canArrivePartly,
  isInterPlant,
  partLotLines,
  canMove,
  moveBlockOf,
  canShip,
  heldLines,
  isSameWarehouse,
  mixedSourceWarehouses,
  moveProblemOf,
  notYetArrived,
  sourceEndOf,
  sourcePickOf,
  qtyProblemOf,
  queuedShipsFor,
  receivedQtyOf,
  toArriveDraft,
  toMoveDraft,
  toShipDraft,
  type DraftLine,
  type StockTransfer,
  type StockTransferLine,
} from './transfer';

const line = (overrides: Partial<DraftLine> = {}): DraftLine => ({
  lotId: 8001,
  lotNo: 'MLOT-2026-0001',
  itemId: 2002,
  uomId: 1001,
  fromLocationId: 3001,
  warehouseId: 1001,
  businessUnitId: 1001,
  onHandQty: 120,
  held: false,
  qty: '',
  ...overrides,
});

const from = { warehouseId: 1001, businessUnitId: 1001 };
const to = { warehouseId: 1003, businessUnitId: 1001 };

const transfer = (): StockTransfer => ({
  stockTransferId: 7001,
  stockTransferNo: 'ST-2026-000001',
  transferTypeCode: NORMAL,
  fromBusinessUnitId: 1001,
  toBusinessUnitId: 1001,
  fromWarehouseId: 1001,
  toWarehouseId: 1003,
  requestedAt: '2026-09-07T09:00:00+09:00',
  statusCode: 'IN_TRANSIT',
  versionNo: 1,
});

const shippedLine = (overrides: Partial<StockTransferLine> = {}): StockTransferLine => ({
  stockTransferLineId: 7101,
  stockTransferId: 7001,
  lineNo: 1,
  itemId: 2002,
  lotId: 8001,
  requestedQty: 80,
  shippedQty: 80,
  receivedQty: 0,
  uomId: 1001,
  fromLocationId: 3001,
  toLocationId: 3005,
  ...overrides,
});

describe('반출 수량 검사', () => {
  it('숫자가 아니면 막는다', () => {
    expect(qtyProblemOf(line({ qty: '열' }))).toBe('notNumber');
  });

  it('0 이하를 막는다', () => {
    expect(qtyProblemOf(line({ qty: '0' }))).toBe('notPositive');
    expect(qtyProblemOf(line({ qty: '-1' }))).toBe('notPositive');
  });

  it('재고보다 많이 내보낼 수 없다', () => {
    expect(qtyProblemOf(line({ qty: '120' }))).toBeNull();
    expect(qtyProblemOf(line({ qty: '121' }))).toBe('overStock');
  });

  it('안 적은 줄은 문제로 보지 않는다', () => {
    expect(qtyProblemOf(line())).toBeNull();
  });
});

describe('반출 가능 여부', () => {
  const lines = [line({ qty: '80' })];

  it('사번이 없으면 반출할 수 없다', () => {
    expect(canShip(lines, false, 0)).toBe(false);
  });

  it('한 줄도 적지 않으면 반출할 수 없다', () => {
    expect(canShip([line()], true, 0)).toBe(false);
  });

  it('수량이 잘못된 줄이 있으면 반출할 수 없다', () => {
    expect(canShip([line({ qty: '121' })], true, 0)).toBe(false);
  });

  it('큐에 이 LOT 의 반출이 담겨 있으면 반출할 수 없다', () => {
    expect(canShip(lines, true, 1)).toBe(false);
  });

  it('적은 줄이 있고 수량이 맞으면 반출한다', () => {
    expect(canShip(lines, true, 0)).toBe(true);
  });

  it('큐에서 이 LOT 의 반출만 센다', () => {
    const entries = [
      { body: { lines: [{ lotId: 8001 }] } },
      { body: { lines: [{ lotId: 8002 }] } },
      { body: { lines: [{ lotId: 8003 }, { lotId: 8001 }] } },
    ];

    expect(queuedShipsFor(entries, [8001])).toBe(2);
    expect(queuedShipsFor(entries, [8004])).toBe(0);
  });

  it('본문이 없는 건은 세지 않는다', () => {
    expect(queuedShipsFor([{}], [8001])).toBe(0);
  });
});

describe('보류 중인 LOT', () => {
  it('보류여도 반출을 막지 않는다', () => {
    expect(canShip([line({ qty: '80', held: true })], true, 0)).toBe(true);
  });

  it('보류인 줄을 번호로 짚는다', () => {
    const lines = [line({ qty: '80', held: true }), line({ lotId: 8002, lotNo: 'B', qty: '10' })];

    expect(heldLines(lines).map((each) => each.lotNo)).toEqual(['MLOT-2026-0001']);
  });

  it('안 적은 줄은 보류여도 짚지 않는다', () => {
    expect(heldLines([line({ held: true })])).toHaveLength(0);
  });
});

describe('같은 창고 안 이동', () => {
  it('출발과 도착 창고가 같으면 같은 창고 안이다', () => {
    expect(isSameWarehouse(1001, 1001)).toBe(true);
    expect(isSameWarehouse(1001, 1003)).toBe(false);
  });
});

describe('같은 창고 안 위치 이동', () => {
  const now = new Date('2026-09-07T09:12:00+09:00');
  const known = (overrides: Partial<DraftLine> = {}) => line({ qty: '80', ...overrides });

  it('도착 위치가 없으면 옮길 수 없다', () => {
    expect(canMove([known()], null, true, 0)).toBe(false);
    expect(canMove([known()], 3005, true, 0)).toBe(true);
  });

  it('이미 그 위치에 있는 자재가 있으면 옮길 수 없고 몇 번째인지 낸다', () => {
    const lines = [known(), known({ lotId: 8002, lotNo: 'B', fromLocationId: 3005 })];

    expect(moveProblemOf(lines, 3005)).toEqual({ kind: 'samePlace', at: 1 });
    expect(canMove(lines, 3005, true, 0)).toBe(false);
  });

  it('아직 전송되지 않은 이동이 있는 LOT 은 또 옮길 수 없다', () => {
    expect(canMove([known()], 3005, true, 1)).toBe(false);
  });

  it('입력한 자재만, 상태를 바꾸지 않고 도착 위치와 함께 싣는다', () => {
    const draft = toMoveDraft(
      1001,
      { locationId: 3005, locationCode: 'A-01-02' },
      [known(), line({ lotId: 8002 })],
      now,
      '100028',
    );

    expect(draft.method).toBe('POST');
    expect(draft.path).toBe('/logistics/location-moves');
    expect(draft.workerNo).toBe('100028');
    expect(draft.body).toEqual({
      warehouseId: 1001,
      businessDate: '2026-09-07',
      occurredAt: now.toISOString(),
      lines: [
        {
          lotId: 8001,
          fromLocationId: 3001,
          toLocationId: 3005,
          qty: 80,
        },
      ],
    });
  });

  it('어느 LOT 을 어느 위치로 옮긴 기록인지 한 줄로 싣는다', () => {
    const draft = toMoveDraft(
      1001,
      { locationId: 3005, locationCode: 'A-01-02' },
      [known(), known({ lotId: 8002, lotNo: 'B' })],
      now,
      '100028',
    );

    expect(draft.summary).toBe('MLOT-2026-0001 외 1건 → A-01-02');
  });
});

describe('서로 다른 창고의 LOT 을 섞으면', () => {
  const mixed = [
    line({ qty: '80' }),
    line({ lotId: 8002, lotNo: 'B', warehouseId: 1002, businessUnitId: 1002, qty: '10' }),
  ];

  it('섞였다고 판정한다', () => {
    expect(mixedSourceWarehouses(mixed)).toBe(true);
    expect(mixedSourceWarehouses([line({ qty: '80' })])).toBe(false);
  });

  it('반출을 막는다', () => {
    expect(canShip(mixed, true, 0)).toBe(false);
  });

  it('안 적은 줄이 다른 창고여도 막지 않는다', () => {
    const idle = [
      line({ qty: '80' }),
      line({ lotId: 8002, warehouseId: 1002, businessUnitId: 1002 }),
    ];

    expect(mixedSourceWarehouses(idle)).toBe(false);
    expect(canShip(idle, true, 0)).toBe(true);
  });
});

describe('반출에 쓸 잔고 줄', () => {
  const wh = [
    { warehouseId: 1001, businessUnitId: 1001 },
    { warehouseId: 1002, businessUnitId: 2002 },
  ];

  it('줄에 사업장이 실려 오면 그것을 쓴다', () => {
    const pick = sourcePickOf(
      [{ onHandQty: 300, locationId: 3001, warehouseId: 1001, businessUnitId: 9009 }],
      wh,
    );

    expect(pick).toMatchObject({ kind: 'row', businessUnitId: 9009 });
  });

  it('줄에 사업장이 없으면 출발 창고에서 가져온다', () => {
    const pick = sourcePickOf([{ onHandQty: 300, locationId: 3001, warehouseId: 1002 }], wh);

    expect(pick).toMatchObject({ kind: 'row', businessUnitId: 2002 });
  });

  it('사업장이 없어도 재고 없음으로 읽지 않는다', () => {
    const pick = sourcePickOf([{ onHandQty: 300, locationId: 3001, warehouseId: 1002 }], wh);

    expect(pick.kind).not.toBe('noStock');
  });

  it('재고가 없으면 재고 없음이다', () => {
    expect(sourcePickOf([{ onHandQty: 0, locationId: 3001, warehouseId: 1001 }], wh).kind).toBe(
      'noStock',
    );
  });

  it('위치가 없는 줄은 받지 않는다', () => {
    expect(sourcePickOf([{ onHandQty: 300, warehouseId: 1001 }], wh).kind).toBe('noStock');
  });

  it('이동 중 재고는 내지 않는다', () => {
    expect(
      sourcePickOf(
        [
          {
            onHandQty: 300,
            locationId: 3001,
            warehouseId: 1001,
            inventoryStatusCode: 'IN_TRANSIT',
          },
        ],
        wh,
      ).kind,
    ).toBe('inTransit');
    expect(
      sourcePickOf(
        [
          {
            onHandQty: 300,
            locationId: 3009,
            warehouseId: 1002,
            inventoryStatusCode: 'IN_TRANSIT',
          },
          { onHandQty: 120, locationId: 3001, warehouseId: 1001, inventoryStatusCode: 'AVAILABLE' },
        ],
        wh,
      ),
    ).toMatchObject({ kind: 'row', locationId: 3001 });
  });

  it('출발 창고를 모르면 재고 없음과 다르게 말한다', () => {
    const pick = sourcePickOf([{ onHandQty: 300, locationId: 3001, warehouseId: 7777 }], wh);

    expect(pick.kind).toBe('unknownBusinessUnit');
  });

  it('앞 자리에서 사업장을 못 정하면 다음 자리를 본다', () => {
    const pick = sourcePickOf(
      [
        { onHandQty: 120, locationId: 3009, warehouseId: 7777 },
        { onHandQty: 300, locationId: 3001, warehouseId: 1002 },
      ],
      wh,
    );

    expect(pick).toMatchObject({ kind: 'row', locationId: 3001, businessUnitId: 2002 });
  });
});

describe('출발 쪽 사업장', () => {
  it('적은 줄에서 창고와 사업장을 함께 꺼낸다', () => {
    const end = sourceEndOf([line({ qty: '80', warehouseId: 1002, businessUnitId: 1002 })]);

    expect(end).toEqual({ warehouseId: 1002, businessUnitId: 1002 });
  });

  it('적은 줄이 없으면 아직 정해지지 않았다', () => {
    expect(sourceEndOf([line()])).toBeNull();
  });

  it('도착 사업장과 다른 값이 그대로 실린다', () => {
    const now = new Date('2026-09-07T09:12:00+09:00');
    const draft = toShipDraft(
      NORMAL,
      { warehouseId: 1001, businessUnitId: 1001 },
      { warehouseId: 1003, businessUnitId: 2002 },
      3005,
      [line({ qty: '80' })],
      now,
      '100028',
    );
    const body = draft.body as { fromBusinessUnitId: number; toBusinessUnitId: number };

    expect(body.fromBusinessUnitId).toBe(1001);
    expect(body.toBusinessUnitId).toBe(2002);
  });
});

describe('도착 가능 여부', () => {
  it('반출된 이동이 없으면 도착할 수 없다', () => {
    expect(canArrive(null, 3005, true)).toBe(false);
  });

  it('도착 위치가 없으면 도착할 수 없다', () => {
    expect(canArrive(transfer(), null, true)).toBe(false);
  });

  it('사번이 없으면 도착할 수 없다', () => {
    expect(canArrive(transfer(), 3005, false)).toBe(false);
  });

  it('셋이 갖춰지면 도착한다', () => {
    expect(canArrive(transfer(), 3005, true)).toBe(true);
  });
});

describe('보낼 것', () => {
  const now = new Date('2026-09-07T09:12:00+09:00');

  it('적은 줄만 싣는다', () => {
    const draft = toShipDraft(
      NORMAL,
      from,
      to,
      3005,
      [line({ qty: '80' }), line({ lotId: 8002 })],
      now,
      '100028',
    );
    const body = draft.body as { lines: { lotId: number }[] };

    expect(body.lines).toHaveLength(1);
    expect(body.lines[0]?.lotId).toBe(8001);
  });

  it('어느 LOT 을 어디로 보낸 기록인지 한 줄로 싣는다', () => {
    const draft = toShipDraft(
      NORMAL,
      from,
      to,
      3005,
      [line({ qty: '80' }), line({ lotId: 8002, lotNo: 'LOT-B', qty: '5' }), line({ lotId: 8003 })],
      now,
      '100028',
      '합성 생산창고',
    );

    expect(draft.summary).toBe(`${line().lotNo} 외 1건 → 합성 생산창고`);
  });

  it('도착 위치를 라인마다 싣는다', () => {
    const draft = toShipDraft(NORMAL, from, to, 3005, [line({ qty: '80' })], now, '100028');
    const body = draft.body as { lines: { toLocationId: number }[] };

    expect(body.lines[0]?.toLocationId).toBe(3005);
  });

  it('사업장 식별자를 창고에서 가져와 싣는다', () => {
    const draft = toShipDraft(NORMAL, from, to, 3005, [line({ qty: '80' })], now, '100028');
    const body = draft.body as { fromBusinessUnitId: number; toBusinessUnitId: number };

    expect(body.fromBusinessUnitId).toBe(1001);
    expect(body.toBusinessUnitId).toBe(1001);
  });

  it('불량 반출도 같은 경로로 보낸다', () => {
    const draft = toShipDraft(DEFECT_RETURN, from, to, 3005, [line({ qty: '80' })], now, '100028');
    const body = draft.body as { transferTypeCode: string };

    expect(body.transferTypeCode).toBe('DEFECT_RETURN');
    expect(draft.path).toBe('/logistics/stock-transfers');
  });

  it('업무일자는 공장 날짜로 싣는다', () => {
    const night = new Date('2026-12-12T18:30:00Z');
    const draft = toShipDraft(NORMAL, from, to, 3005, [line({ qty: '80' })], night, '100028');
    const body = draft.body as { businessDate: string };

    expect(body.businessDate).toBe('2026-12-13');
  });

  it('도착은 그 이동을 가리켜 보낸다', () => {
    const draft = toArriveDraft(
      transfer(),
      [{ line: shippedLine(), receivedQty: 80 }],
      3005,
      now,
      '100028',
    );

    expect(draft.path).toBe('/logistics/stock-transfers/7001:arrive');
  });

  it('도착 수량은 받은 만큼으로 적고 받지 않은 LOT 은 싣지 않는다', () => {
    const draft = toArriveDraft(
      transfer(),
      [{ line: shippedLine({ shippedQty: 75 }), receivedQty: 60 }],
      3005,
      now,
      '100028',
    );
    const body = draft.body as {
      lines: { stockTransferLineId: number; receivedQty: number; toLocationId: number }[];
    };

    expect(body.lines).toEqual([
      { stockTransferLineId: 7101, receivedQty: 60, toLocationId: 3005 },
    ]);
  });
});

describe('일부만 도착한 이동', () => {
  const first = shippedLine({ stockTransferLineId: 7101, lineNo: 1, lotId: 8001, shippedQty: 80 });
  const second = shippedLine({ stockTransferLineId: 7102, lineNo: 2, lotId: 8002, shippedQty: 40 });

  it('생산 창고에서 자재 창고로 돌아온 이동만 일부 도착을 받는다', () => {
    const production = { warehouseTypeCode: 'PRODUCTION' };
    const material = { warehouseTypeCode: 'MATERIAL' };

    expect(canArrivePartly(production, material)).toBe(true);
    expect(canArrivePartly(material, production)).toBe(false);
    expect(canArrivePartly(material, material)).toBe(false);
    expect(canArrivePartly(undefined, material)).toBe(false);
  });

  it('받은 수량을 고치지 않으면 반출한 만큼, 반출 수량이 비면 요청 수량으로 받는다', () => {
    expect(receivedQtyOf(first, new Map())).toBe(80);
    expect(receivedQtyOf(shippedLine({ shippedQty: undefined }), new Map())).toBe(80);
  });

  it('고친 수량이 비었거나 0 이거나 반출보다 많으면 받지 못한다', () => {
    expect(receivedQtyOf(first, new Map([[7101, '']]))).toBeNull();
    expect(receivedQtyOf(first, new Map([[7101, '0']]))).toBeNull();
    expect(receivedQtyOf(first, new Map([[7101, '81']]))).toBeNull();
    expect(receivedQtyOf(first, new Map([[7101, '12.5']]))).toBe(12.5);
  });

  it('확인한 LOT 만 받고, 수량이 틀린 LOT 이 있으면 받지 않는다', () => {
    expect(arrivedLinesOf([first, second], new Set([8001]), new Map())).toEqual([
      { line: first, receivedQty: 80 },
    ]);
    expect(arrivedLinesOf([first, second], new Set([8001]), new Map([[7101, '0']]))).toBeNull();
    expect(arrivedLinesOf([first, second], new Set([8001]), new Map([[7102, '0']]))).toEqual([
      { line: first, receivedQty: 80 },
    ]);
  });

  it('오지 않은 LOT 과 덜 받은 LOT 을 차이로 센다', () => {
    const gaps = arrivalGapsOf([second, first], [{ line: first, receivedQty: 70 }]);

    expect(gaps.map((gap) => [gap.line.lotId, gap.shippedQty, gap.receivedQty])).toEqual([
      [8001, 80, 70],
      [8002, 40, 0],
    ]);
    expect(
      arrivalGapsOf(
        [first, second],
        [
          { line: first, receivedQty: 80 },
          { line: second, receivedQty: 40 },
        ],
      ),
    ).toEqual([]);
  });
});

describe('도착 창고 차례', () => {
  it('코드 차례로 두고 OH 외주처 창고는 맨 아래로 보낸다', () => {
    const codes = ['OH100073', 'S540', '100667', 'OH10076', 'WH21', 'S210']
      .map((warehouseCode) => ({ warehouseCode }))
      .sort(byDestinationOrder)
      .map((each) => each.warehouseCode);

    expect(codes).toEqual(['100667', 'S210', 'S540', 'WH21', 'OH100073', 'OH10076']);
  });
});

describe('위치 이동을 막는 까닭', () => {
  it('자재가 이 PDA 의 창고에 있으면 막지 않는다', () => {
    expect(moveBlockOf(1003, 1003)).toBeNull();
  });

  it('자재가 다른 창고에 있으면 막는다', () => {
    expect(moveBlockOf(1001, 1003)).toBe('other');
  });

  it('이 PDA 에 창고가 지정되어 있지 않으면 막는다', () => {
    expect(moveBlockOf(null, 1003)).toBe('unassigned');
  });

  it('이 PDA 의 창고를 아직 모르면 막는다', () => {
    expect(moveBlockOf(undefined, 1003)).toBe('unknown');
  });

  it('스캔한 자재가 없으면 다른 창고라고 하지 않는다', () => {
    expect(moveBlockOf(1001, null)).toBeNull();
  });
});

describe('공장간 이동', () => {
  const production = { warehouseTypeCode: 'PRODUCTION' };
  const material = { warehouseTypeCode: 'MATERIAL' };

  it('도착은 LOT 을 빼고 받을 수 있지만 받은 수량은 고치지 않는다', () => {
    expect(arrivalModeOf({ interPlant: true }, production, material)).toBe('lots');
    expect(arrivalModeOf({ interPlant: true }, material, material)).toBe('lots');
  });

  it('같은 공장 이동의 도착 방식은 그대로다', () => {
    expect(arrivalModeOf({ interPlant: false }, production, material)).toBe('partly');
    expect(arrivalModeOf({}, production, material)).toBe('partly');
    expect(arrivalModeOf({}, material, production)).toBe('all');
  });

  it('도착 응답에 실린 수입검사 의뢰 수를 센다', () => {
    expect(arrivalInspectionCountOf({ inspectionRequests: [{}, {}] })).toBe(2);
    expect(arrivalInspectionCountOf({ inspectionRequests: [] })).toBe(0);
    expect(arrivalInspectionCountOf({ stockTransfer: {} })).toBe(0);
    expect(arrivalInspectionCountOf(undefined)).toBe(0);
  });

  it('출발 창고와 도착 창고의 공장이 다를 때만 공장간 이동으로 본다', () => {
    expect(isInterPlant({ plantId: 11 }, { plantId: 13 })).toBe(true);
    expect(isInterPlant({ plantId: 11 }, { plantId: 11 })).toBe(false);
    expect(isInterPlant(undefined, { plantId: 13 })).toBe(false);
  });

  it('이미 받았거나 도착이 전송 대기 중인 이동은 받을 이동에서 뺀다', () => {
    const transfers = [1, 2, 3].map((stockTransferId) => ({ transfer: { stockTransferId } }));
    const queued = [
      { path: '/logistics/stock-transfers/2:arrive' },
      { path: '/logistics/stock-transfers' },
    ];

    expect(
      notYetArrived(transfers, queued, new Set([3])).map((each) => each.transfer.stockTransferId),
    ).toEqual([1]);
  });

  it('재고 전량이 아닌 반출 수량을 찾는다', () => {
    const whole = line({ lotId: 1, onHandQty: 80, qty: '80' });
    const part = line({ lotId: 2, onHandQty: 80, qty: '30' });
    const blank = line({ lotId: 3, onHandQty: 80, qty: '' });

    expect(partLotLines([whole, part, blank])).toEqual([part]);
  });
});
