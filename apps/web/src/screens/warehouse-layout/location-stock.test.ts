import { describe, expect, it } from 'vitest';

import { toLocationStockRows, withStockedAncestors, type StockBalance } from './location-stock';
import type { LocationView } from './types';

const location = (
  locationId: number,
  locationCode: string,
  parentLocationId: number | null,
): LocationView => ({
  locationId,
  warehouseId: 12,
  parentLocationId,
  locationCode,
  locationName: locationCode,
  aliasName: null,
  locationLevelCode: 'ZONE',
  systemRoleCode: null,
  isActive: true,
  isLeaf: true,
  hasItemRestriction: false,
  itemRestricted: false,
});

const LOCATIONS: LocationView[] = [
  location(1, 'Z01', null),
  location(2, 'Z01-R001', 1),
  location(3, 'Z01-R001-L01', 2),
  location(4, 'Z01-R001-L01-C01', 3),
  location(5, 'Z01-R001-L01-C02', 3),
  location(6, 'Z01-R002', 1),
];

const balance = (
  locationId: number | null,
  itemCode: string,
  lotNo: string | null,
  onHandQty: number,
): StockBalance => ({
  groupBy: 'LOCATION',
  locationId,
  itemId: 1,
  itemCode,
  itemName: `${itemCode} 이름`,
  lotNo,
  ownershipTypeCode: 'OWNED',
  onHandQty,
  reservedQty: 0,
  pickedQty: 0,
  blockedQty: 0,
  inTransitQty: 0,
  availableQty: onHandQty,
  uomId: 7,
  qualityStatusCode: 'NORMAL',
});

describe('위치별 재고 표시', () => {
  it('재고가 있는 위치와 그 조상 전부가 재고 있음이다', () => {
    expect([...withStockedAncestors([4], LOCATIONS)].sort()).toEqual([1, 2, 3, 4]);
  });

  it('목록에 없는 위치의 재고는 버리지 않고 그 위치만 재고 있음이다', () => {
    expect([...withStockedAncestors([99], LOCATIONS)]).toEqual([99]);
  });
});

describe('고른 위치의 재고 줄', () => {
  it('서버가 준 순서 그대로 줄을 만들고 위치가 없는 줄은 뺀다', () => {
    const rows = toLocationStockRows(
      [
        balance(4, 'ITEM-A', 'LOT-1', 2),
        balance(null, 'ITEM-Z', null, 5),
        balance(5, 'ITEM-B', 'LOT-2', 4),
      ],
      LOCATIONS,
    );

    expect(rows.map((row) => [row.locationCode, row.itemCode, row.lotNo, row.onHandQty])).toEqual([
      ['Z01-R001-L01-C01', 'ITEM-A', 'LOT-1', 2],
      ['Z01-R001-L01-C02', 'ITEM-B', 'LOT-2', 4],
    ]);
  });

  it('별칭이 있는 위치는 별칭과 코드를 함께 적는다', () => {
    const locations = LOCATIONS.map((row) =>
      row.locationId === 4 ? { ...row, aliasName: 'A1.1' } : row,
    );
    const rows = toLocationStockRows(
      [balance(4, 'ITEM-A', 'LOT-1', 10), balance(5, 'ITEM-B', 'LOT-2', 3)],
      locations,
    );

    expect(rows.map((row) => row.locationLabel)).toEqual([
      'A1.1 (Z01-R001-L01-C01)',
      'Z01-R001-L01-C02',
    ]);
  });
});
