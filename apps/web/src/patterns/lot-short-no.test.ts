import { describe, expect, it } from 'vitest';

import { lotNoPartsOf, shortLotNoOf } from './lot-short-no';

describe('shortLotNoOf', () => {
  it.each([
    ['M00000320261216000105QZC4A8SQPKAJU', '1216-105'],
    ['M00000320261216000105QZC4A8SQPKAJU-S1', '1216-105-S1'],
    ['M00000420270103123456QZC4A8SQPKAJU-S12', '0103-123456-S12'],
  ])('%s → %s', (lotNo, short) => {
    expect(shortLotNoOf(lotNo)).toBe(short);
  });

  it.each(['SYN0509-00016|1200|261217|1|0030-S1', 'M0000032026', '', '#12'])(
    '형식이 다른 %s 는 줄이지 않는다',
    (lotNo) => {
      expect(shortLotNoOf(lotNo)).toBeNull();
    },
  );

  it('나눈 두 조각을 이으면 전체 번호다', () => {
    const lotNo = 'M00000320261216000105QZC4A8SQPKAJU-S1';
    const parts = lotNoPartsOf(lotNo);

    expect(`${parts?.head ?? ''}${parts?.tail ?? ''}`).toBe(lotNo);
    expect(parts?.head.endsWith('000105')).toBe(true);
  });
});
