import { describe, expect, it } from 'vitest';

import { searchLocations } from './location-search';
import type { Location } from './types';

const location = (
  locationCode: string,
  aliasName: string | null,
  locationName = locationCode,
): Location => ({ locationCode, aliasName, locationName }) as Location;

const LOCATIONS = [
  location('WH32-A01', '입구 선반 1단'),
  location('WH32-A02', 'Kệ Đầu vào 2'),
  location('WH32-B01', null, '안쪽 랙'),
  location('WH32-B02', '출구 선반', '숨은 이름'),
];

const found = (query: string): string[] =>
  searchLocations(LOCATIONS, query).map((each) => each.locationCode);

describe('적재 위치 검색', () => {
  it.each([
    ['별칭 일부', '입구', ['WH32-A01']],
    ['띄어쓰기를 뺀 별칭', '입구선반', ['WH32-A01']],
    ['차례가 다른 낱말 여럿', '1단 입구', ['WH32-A01']],
    ['성조 · 대소문자 없는 베트남어 별칭', 'ke dau vao', ['WH32-A02']],
    ['별칭이 없는 위치의 이름', '안쪽', ['WH32-B01']],
    ['위치 코드 일부', 'b0', ['WH32-B01', 'WH32-B02']],
    ['별칭과 위치 코드를 함께', '선반 b02', ['WH32-B02']],
  ])('%s 로 찾는다', (_case, query, codes) => {
    expect(found(query)).toEqual(codes);
  });

  it('목록에 보이지 않는 이름으로는 찾지 않는다', () => {
    expect(found('숨은')).toEqual([]);
  });

  it('빈 검색어면 모두 보인다', () => {
    expect(found('  ')).toHaveLength(LOCATIONS.length);
  });
});
