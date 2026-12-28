import { describe, expect, it } from 'vitest';

import { locationMarkerLabel, locationOptionLabel } from './location-label';

describe('locationMarkerLabel', () => {
  it('US2-2 별칭이 있으면 별칭만(앞뒤 공백 뺌)', () => {
    expect(
      locationMarkerLabel({
        locationCode: 'Z01-R001',
        aliasName: '  A열 1번 랙 ',
        locationName: 'X',
      }),
    ).toBe('A열 1번 랙');
  });

  it('US2-3 별칭이 없거나 공백뿐이면 코드', () => {
    expect(locationMarkerLabel({ locationCode: 'Z01-R001', aliasName: null })).toBe('Z01-R001');
    expect(locationMarkerLabel({ locationCode: 'Z01-R001', aliasName: '   ' })).toBe('Z01-R001');
    expect(locationMarkerLabel({ locationCode: 'Z01-R001' })).toBe('Z01-R001');
  });

  it('별칭이 없으면 위치명을 표식에 쓴다', () => {
    expect(locationMarkerLabel({ locationCode: 'Z01', locationName: 'A동', aliasName: '' })).toBe(
      'A동',
    );
    expect(locationMarkerLabel({ locationCode: 'Z01', locationName: '  ', aliasName: null })).toBe(
      'Z01',
    );
  });

  it('별칭이 없는 시스템 위치는 코드 대신 역할 이름을 쓴다', () => {
    expect(locationMarkerLabel({ locationCode: 'D28Z-SYS-WHOLE', aliasName: null })).toBe(
      '창고 전체',
    );
    expect(locationMarkerLabel({ locationCode: 'G825-SYS-STAGING', aliasName: null })).toBe(
      '적치 대기',
    );
    expect(locationMarkerLabel({ locationCode: 'G825-SYS-STAGING', aliasName: '앞마당' })).toBe(
      '앞마당',
    );
  });
});

describe('locationOptionLabel', () => {
  it('별칭이 있으면 「별칭 (코드)」', () => {
    expect(
      locationOptionLabel({
        locationCode: 'Z01-R001',
        locationName: 'Z01-R001',
        aliasName: 'A열 1번 랙',
      }),
    ).toBe('A열 1번 랙 (Z01-R001)');
  });

  it('US2-4 별칭이 이름보다 앞선다', () => {
    expect(
      locationOptionLabel({ locationCode: 'Z01', locationName: '옛 이름', aliasName: ' A동 ' }),
    ).toBe('A동 (Z01)');
  });

  it('별칭이 공백뿐이고 이름이 코드와 다르면 「이름 (코드)」', () => {
    expect(
      locationOptionLabel({
        locationCode: 'SYS-STAGING',
        locationName: '적치 대기',
        aliasName: ' ',
      }),
    ).toBe('적치 대기 (SYS-STAGING)');
  });

  it('US2-4 별칭이 없고 이름이 코드와 같거나 비면 코드만', () => {
    expect(
      locationOptionLabel({ locationCode: 'Z01-R002', locationName: 'Z01-R002', aliasName: null }),
    ).toBe('Z01-R002');
    expect(locationOptionLabel({ locationCode: 'Z01-R002', locationName: ' Z01-R002 ' })).toBe(
      'Z01-R002',
    );
    expect(locationOptionLabel({ locationCode: 'Z01-R002', locationName: null })).toBe('Z01-R002');
    expect(locationOptionLabel({ locationCode: 'Z01-R002' })).toBe('Z01-R002');
  });
});
