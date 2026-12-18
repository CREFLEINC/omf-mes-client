import { describe, expect, it } from 'vitest';

import { newWorkbook } from '../../patterns/xlsx-cell';
import { parentPathOf } from './leaf-rows';
import {
  buildLocationExportRows,
  fillLocationExport,
  locationExportFileName,
} from './location-export';
import type { Location } from './types';

const loc = (over: Partial<Location> & Pick<Location, 'locationId' | 'locationCode'>): Location =>
  ({
    warehouseId: 1,
    parentLocationId: null,
    locationName: over.locationCode,
    isActive: true,
    aliasName: null,
    locationLevelCode: null,
    isLeaf: false,
    systemRoleCode: null,
    hasItemRestriction: false,
    itemRestricted: false,
    ...over,
  }) as Location;

const ZONE = loc({ locationId: 1, locationCode: 'Z01', locationLevelCode: 'ZONE', aliasName: 'A' });
const RACK = loc({
  locationId: 2,
  locationCode: 'Z01-R001',
  locationLevelCode: 'RACK',
  parentLocationId: 1,
  aliasName: 'A1',
});
const LEVEL = loc({
  locationId: 3,
  locationCode: 'Z01-R001-L01',
  locationLevelCode: 'LEVEL',
  parentLocationId: 2,
  isLeaf: true,
  aliasName: 'A1.1',
});
const LEVEL_OFF = loc({
  locationId: 4,
  locationCode: 'Z01-R001-L02',
  locationLevelCode: 'LEVEL',
  parentLocationId: 2,
  isLeaf: true,
  isActive: false,
});
const STAGING = loc({
  locationId: 5,
  locationCode: 'SYS-STAGING',
  locationLevelCode: 'ZONE',
  isLeaf: true,
  systemRoleCode: 'PUTAWAY_STAGING',
});
const ALL = [STAGING, LEVEL_OFF, LEVEL, RACK, ZONE];
const byId = new Map(ALL.map((item) => [item.locationId, item] as const));
const WAREHOUSE = { warehouseCode: 'WH32', warehouseName: '부자재 창고' };

describe('말단 위치 엑셀', () => {
  it('목록 보기와 같은 말단 위치만 코드 차례로 담는다', () => {
    const rows = buildLocationExportRows(WAREHOUSE, ALL, (item) => parentPathOf(item, byId));

    expect(rows).toEqual([
      {
        warehouseCode: 'WH32',
        warehouseName: '부자재 창고',
        locationCode: 'Z01-R001-L01',
        aliasName: 'A1.1',
        parentPath: 'A1',
        locationLevel: '층',
        isActive: '사용',
      },
      {
        warehouseCode: 'WH32',
        warehouseName: '부자재 창고',
        locationCode: 'Z01-R001-L02',
        aliasName: 'Z01-R001-L02',
        parentPath: 'A1',
        locationLevel: '층',
        isActive: '미사용',
      },
    ]);
  });

  it('머리 줄과 값을 글자 칸으로 적는다', async () => {
    const rows = buildLocationExportRows(WAREHOUSE, ALL, (item) => parentPathOf(item, byId));
    const sheet = fillLocationExport(await newWorkbook(), rows).worksheets[0];

    expect(sheet?.getRow(1).values).toEqual([
      undefined,
      '창고 코드',
      '창고명',
      '위치 코드',
      '별칭',
      '상위 위치',
      '구분',
      '사용 유무',
    ]);
    expect(sheet?.getRow(2).getCell(3).value).toBe('Z01-R001-L01');
    expect(sheet?.rowCount).toBe(3);
  });

  it('파일 이름에 창고 코드와 날짜를 붙인다', () => {
    expect(locationExportFileName('WH32', new Date(2026, 11, 18))).toBe(
      'Location_WH32_20261218.xlsx',
    );
  });
});
