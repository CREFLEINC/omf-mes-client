import { describe, expect, it } from 'vitest';

import {
  formatQty,
  locationNameOrCode,
  locationNameWithCode,
  lotNoPartsOf,
  plantPartsAt,
  plantToday,
  roundQty,
  shortLotNoOf,
} from './index';

describe('위치 이름', () => {
  it('별칭, 위치명, 위치코드 순으로 고르고 공백만 있으면 없는 것으로 본다', () => {
    expect(locationNameOrCode({ locationCode: 'L1', locationName: '이름', aliasName: 'A' })).toBe(
      'A',
    );
    expect(locationNameOrCode({ locationCode: 'L1', locationName: ' 이름 ', aliasName: ' ' })).toBe(
      '이름',
    );
    expect(locationNameOrCode({ locationCode: 'L1' })).toBe('L1');
  });

  it('이름이 위치코드와 같으면 코드를 두 번 적지 않는다', () => {
    expect(locationNameWithCode({ locationCode: 'L1', locationName: 'L1' })).toBe('L1');
    expect(locationNameWithCode({ locationCode: 'L1', aliasName: 'A' })).toBe('A (L1)');
  });
});

describe('라벨 LOT 번호', () => {
  const lotNo = 'M10010120261216000105ABCDEFGHIJKLM';

  it('월일과 앞자리 0을 뗀 순번으로 줄이고 분할 번호를 남긴다', () => {
    expect(shortLotNoOf(lotNo)).toBe('1216-105');
    expect(shortLotNoOf(`${lotNo}-S2`)).toBe('1216-105-S2');
  });

  it('나눈 조각을 이으면 원래 번호이고, 형식이 다르면 줄이지 않는다', () => {
    const parts = lotNoPartsOf(`${lotNo}-S2`);
    expect(`${parts?.head ?? ''}${parts?.tail ?? ''}`).toBe(`${lotNo}-S2`);
    expect(shortLotNoOf('FLOT-2026-0311')).toBeNull();
  });
});

describe('수량', () => {
  it('소수 여섯 자리로 맞추고 천 단위에 쉼표를 넣는다', () => {
    expect(roundQty(0.1 + 0.2)).toBe(0.3);
    expect(formatQty(1234.5)).toBe('1,234.5');
  });
});

describe('공장 시각', () => {
  it('단말 시간대와 상관없이 공장 날짜와 시각을 낸다', () => {
    expect(plantPartsAt(new Date('2026-12-27T17:30:00Z'))).toEqual({
      date: '2026-12-28',
      time: '00:30',
    });
    expect(plantToday(new Date('2026-12-27T16:59:00Z'))).toBe('2026-12-27');
    expect(plantPartsAt(new Date('x'))).toBeNull();
  });
});
