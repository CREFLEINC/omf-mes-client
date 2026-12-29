import { describe, expect, it } from 'vitest';

import {
  firstPlaceOf,
  pickStocksOf,
  placeNamesOf,
  type PlaceBalance,
  portionPlaceOf,
} from './places';

const row = (overrides: Partial<PlaceBalance> = {}): PlaceBalance => ({
  lotId: 1,
  lotNo: 'P-1',
  lotCreatedAt: '2026-12-01T00:00:00Z',
  locationId: 11,
  locationCode: 'WH-A-01-01',
  locationName: null,
  locationAliasName: 'A-01-01',
  inventoryStatusCode: 'AVAILABLE',
  availableQty: 40,
  reservedQty: 0,
  pickedQty: 0,
  ...overrides,
});

describe('제품 피킹 위치', () => {
  it('먼저 만든 LOT 의 위치부터 놓고 등록 시각이 없는 LOT 은 맨 뒤에 둔다', () => {
    const stocks = pickStocksOf([
      row({ lotId: 3, lotCreatedAt: null, locationAliasName: 'C' }),
      row({ lotId: 2, lotCreatedAt: '2026-12-05T00:00:00Z', locationAliasName: 'B' }),
      row({ lotId: 1, locationAliasName: 'A' }),
    ]);

    expect(placeNamesOf(stocks)).toEqual(['A', 'B', 'C']);
    expect(firstPlaceOf({ kind: 'ready', stocks })).toBe('A');
  });

  it('가용이 없거나 이동 중인 재고는 뺀다', () => {
    expect(
      pickStocksOf([
        row({ availableQty: 0 }),
        row({ lotId: 2, inventoryStatusCode: 'IN_TRANSIT' }),
        row({ lotId: null }),
      ]),
    ).toEqual([]);
  });

  it('일부라도 예약되거나 피킹된 LOT 은 전량 피킹할 수 없으므로 다른 위치 몫까지 뺀다', () => {
    const stocks = pickStocksOf([
      row({ lotId: 1, reservedQty: 10, availableQty: 30 }),
      row({ lotId: 1, locationId: 12, locationAliasName: 'B' }),
      row({ lotId: 2, locationId: 13, locationAliasName: 'C' }),
    ]);

    expect(placeNamesOf(stocks)).toEqual(['C']);
  });

  it('같은 위치에 LOT 이 여럿이면 위치는 한 번만 센다', () => {
    expect(placeNamesOf(pickStocksOf([row(), row({ lotId: 2 })]))).toEqual(['A-01-01']);
  });

  it('별칭이 없으면 위치 이름이나 코드를 쓴다', () => {
    expect(placeNamesOf(pickStocksOf([row({ locationAliasName: null })]))).toEqual(['WH-A-01-01']);
  });
});

describe('portionPlaceOf', () => {
  const portion = {
    warehouseId: 1,
    warehouseCode: 'A',
    warehouseName: '창고 A',
    locationId: 9,
    qty: 10,
  };

  it('위치를 나누지 않는 창고는 시스템 코드 대신 「창고 전체」로 보인다', () => {
    expect(
      portionPlaceOf({
        ...portion,
        locationCode: '89YE-SYS-WHOLE',
        locationSystemRoleCode: 'WAREHOUSE_WHOLE',
      }),
    ).toBe('창고 전체');
  });
});
