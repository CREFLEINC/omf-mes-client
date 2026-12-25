import { describe, expect, it } from 'vitest';

import type { PlacedLocation } from '../pop-location-label/location-layout';
import type { Balance } from './queries';
import { locationStockRows } from './use-stock-locations';

const placeOf = (locationId: number, rackKey: string): PlacedLocation =>
  ({ location: { locationId }, rack: { key: rackKey } }) as unknown as PlacedLocation;
const stockOf = (locationId: number, lotId: number): Balance => ({ locationId, lotId }) as Balance;

const inTransitOf = (locationId: number, lotId: number, onHandQty: number): Balance =>
  ({ locationId, lotId, onHandQty, inTransitQty: 100 }) as Balance;

const PLACES = [placeOf(1, 'A'), placeOf(2, 'A'), placeOf(3, 'B')];
const STOCKS = [stockOf(3, 30), stockOf(1, 10), stockOf(1, 11), stockOf(9, 90)];

const shown = (choice: 'all' | 'stocked' | 'empty') =>
  locationStockRows(PLACES, STOCKS, choice).map((row) => [
    row.place.location.locationId,
    row.stock?.lotId ?? null,
    row.isRackStart,
  ]);

describe('랙 단위 재고 목록', () => {
  it('위치 순서대로 LOT 을 잇고 빈 위치도 한 줄로 두며 랙이 바뀌는 줄을 표시한다', () => {
    expect(shown('all')).toEqual([
      [1, 10, false],
      [1, 11, false],
      [2, null, false],
      [3, 30, true],
    ]);
  });

  it('도착하지 않은 LOT 은 빼고 일부만 도착한 LOT 은 남긴다', () => {
    const rows = locationStockRows(
      PLACES,
      [inTransitOf(1, 10, 0), inTransitOf(3, 30, 40)],
      'stocked',
    );

    expect(rows.map((row) => row.stock?.lotId)).toEqual([30]);
  });

  it('재고 있는 위치와 빈 위치를 나눠 보인다', () => {
    expect(shown('stocked').map(([id]) => id)).toEqual([1, 1, 3]);
    expect(shown('empty')).toEqual([[2, null, false]]);
  });
});
