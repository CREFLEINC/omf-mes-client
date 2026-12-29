import { describe, expect, it } from 'vitest';

import { locationCellText, locationSuggestOptions } from './batch-suggest';
import type { Location } from './types';

const location = (locationCode: string, extra: Partial<Location> = {}): Location => ({
  locationId: 1,
  warehouseId: 501,
  parentLocationId: null,
  locationCode,
  locationName: locationCode,
  aliasName: null,
  locationLevelCode: 'CELL',
  isActive: true,
  isLeaf: true,
  systemRoleCode: null,
  hasItemRestriction: false,
  itemRestricted: false,
  ...extra,
});

describe('위치 칸에 넣는 값', () => {
  it('별칭을 넣고, 별칭이 없거나 빈칸뿐이면 서버가 찾을 수 있는 위치코드를 넣는다', () => {
    expect(locationCellText(location('Z01-R001', { aliasName: ' K-1-1-01 ' }))).toBe('K-1-1-01');
    expect(locationCellText(location('Z01-R002', { aliasName: ' ' }))).toBe('Z01-R002');
    expect(locationCellText(location('Z01-R003', { locationName: '입구 옆' }))).toBe('Z01-R003');
  });

  it('한 창고에서 별칭이 겹치면 서버가 하나로 정하지 못하므로 위치코드를 넣는다', () => {
    const options = locationSuggestOptions([
      location('Z01-R001', { aliasName: 'A1', isLeaf: false }),
      location('Z01-R001-L01', { aliasName: 'A1' }),
      location('Z01-R002', { aliasName: 'B1' }),
      location('Z01-R003', { aliasName: 'C1', isActive: false }),
    ]);
    expect(options).toEqual([
      { code: 'Z01-R001-L01', name: 'A1' },
      { code: 'B1', name: 'Z01-R002' },
    ]);
  });
});
