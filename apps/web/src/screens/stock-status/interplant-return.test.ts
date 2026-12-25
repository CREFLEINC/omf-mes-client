import { describe, expect, it } from 'vitest';

import {
  arrivalLocationOf,
  collectReturnLots,
  returnDestinationsOf,
  toInterplantReturnBody,
  type ReturnWarehouse,
} from './interplant-return';

const warehouse = (
  warehouseId: number,
  plantId: number,
  overrides: Partial<ReturnWarehouse> = {},
): ReturnWarehouse => ({
  warehouseId,
  warehouseCode: `WH-${String(warehouseId)}`,
  warehouseName: `합성 창고 ${String(warehouseId)}`,
  plantId,
  businessUnitId: plantId * 10,
  isDefect: false,
  isActive: true,
  ...overrides,
});

const balance = (lotId: number, locationId: number, onHandQty: number, warehouseId = 21) => ({
  lotId,
  itemId: 501,
  uomId: 7,
  warehouseId,
  locationId,
  onHandQty,
});

const LOTS = [
  { lotId: 1, lotNo: 'LOT-1' },
  { lotId: 2, lotNo: 'LOT-2' },
];

describe('공장간 반송 LOT 모으기', () => {
  it('재고가 있는 LOT 을 통째로 한 줄씩 싣는다', () => {
    expect(
      collectReturnLots(LOTS, [balance(1, 31, 40), balance(1, 32, 0), balance(2, 31, 15)]),
    ).toMatchObject({
      kind: 'ready',
      warehouseId: 21,
      lines: [
        { lotId: 1, qty: 40, locationId: 31 },
        { lotId: 2, qty: 15, locationId: 31 },
      ],
    });
  });

  it('LOT 이 나뉘어 있거나 창고가 다르면 막고, 재고가 없으면 따로 알린다', () => {
    expect(collectReturnLots(LOTS, [balance(1, 31, 40), balance(1, 32, 5)]).kind).toBe('scattered');
    expect(collectReturnLots(LOTS, [balance(1, 31, 40), balance(2, 33, 5, 22)]).kind).toBe(
      'scattered',
    );
    expect(collectReturnLots(LOTS, []).kind).toBe('noStock');
  });
});

describe('공장간 반송 도착지', () => {
  it('보낸 공장의 사용 중인 불량창고만 고른다', () => {
    const defect = warehouse(12, 1, { isDefect: true });

    expect(
      returnDestinationsOf(
        [
          warehouse(11, 1),
          defect,
          warehouse(13, 1, { isDefect: true, isActive: false }),
          warehouse(21, 2, { isDefect: true }),
        ],
        11,
      ),
    ).toEqual([defect]);
  });

  it('창고 전체 위치를 먼저, 없으면 적치 대기 위치를 쓴다', () => {
    const staging = { locationId: 1, isActive: true, systemRoleCode: 'PUTAWAY_STAGING' as const };
    const whole = { locationId: 2, isActive: true, systemRoleCode: 'WAREHOUSE_WHOLE' as const };

    expect(arrivalLocationOf([staging, whole])).toBe(2);
    expect(arrivalLocationOf([staging, { ...whole, isActive: false }])).toBe(1);
    expect(arrivalLocationOf([])).toBeNull();
  });
});

describe('공장간 반송 요청 본문', () => {
  it('반송 처분과 두 공장의 사업부 · 창고 · 위치를 싣는다', () => {
    const lots = collectReturnLots(LOTS, [balance(1, 31, 40)]);
    if (lots.kind !== 'ready') throw new Error('반송할 LOT 이 있어야 한다');

    expect(
      toInterplantReturnBody({
        decisionId: 77,
        from: warehouse(21, 2),
        to: warehouse(12, 1),
        toLocationId: 2,
        lines: lots.lines,
        now: new Date('2026-12-25T18:30:00.000Z'),
      }),
    ).toEqual({
      transferTypeCode: 'INTERPLANT_RETURN',
      returnDecisionId: 77,
      fromBusinessUnitId: 20,
      toBusinessUnitId: 10,
      fromWarehouseId: 21,
      toWarehouseId: 12,
      businessDate: '2026-12-26',
      occurredAt: '2026-12-25T18:30:00.000Z',
      lines: [
        {
          itemId: 501,
          lotId: 1,
          requestedQty: 40,
          uomId: 7,
          fromLocationId: 31,
          toLocationId: 2,
        },
      ],
    });
  });
});
