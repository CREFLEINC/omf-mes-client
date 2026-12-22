import { describe, expect, it } from 'vitest';

import { buildZones, idsOf, racksOf } from './location-layout';
import type { Location } from './types';

const at = (
  locationId: number,
  locationCode: string,
  parentLocationId: number | null,
  locationLevelCode?: string,
): Location =>
  ({
    locationId,
    warehouseId: 7,
    parentLocationId,
    locationCode,
    locationName: locationCode,
    aliasName: null,
    isActive: true,
    ...(locationLevelCode === undefined ? {} : { locationLevelCode }),
  }) as unknown as Location;

describe('buildZones', () => {
  it('구역 → 랙 → 층 → 위치로 나누고, 층은 위층부터 놓는다', () => {
    const all = [
      at(1, 'W-Z01', null, 'ZONE'),
      at(2, 'W-Z01-R001', 1, 'RACK'),
      at(3, 'W-Z01-R001-L01', 2, 'LEVEL'),
      at(4, 'W-Z01-R001-L02', 2, 'LEVEL'),
      at(5, 'W-Z01-R001-L01-C01', 3, 'CELL'),
      at(6, 'W-Z01-R001-L02-C01', 4, 'CELL'),
    ];
    const zones = buildZones(all, all.slice(4));

    expect(zones).toHaveLength(1);
    expect(zones[0]?.racks[0]?.kind).toBe('rack');
    expect(zones[0]?.racks[0]?.rows.map((row) => row.level)).toEqual(['2', '1']);
    expect(idsOf(racksOf(zones))).toEqual([6, 5]);
  });

  it('윗단계 코드가 없으면 깊이로 단계를 정한다', () => {
    const all = [at(1, 'W-A', null), at(2, 'W-A-1', 1), at(3, 'W-A-1-1', 2)];
    const zones = buildZones(all, all.slice(2));

    expect(zones[0]?.name).toBe('W-A');
    expect(zones[0]?.racks[0]?.name).toBe('W-A-1');
  });

  it('윗단계가 없는 위치끼리는 한 묶음으로 모은다', () => {
    const leaves = [at(1, 'W-01', null), at(2, 'W-02', null)];
    const racks = racksOf(buildZones(leaves, leaves));

    expect(racks).toHaveLength(1);
    expect(racks[0]?.kind).toBe('loose');
    expect(idsOf(racks)).toEqual([1, 2]);
  });
});
