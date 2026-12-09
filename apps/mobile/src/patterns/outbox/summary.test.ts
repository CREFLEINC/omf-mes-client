import { describe, expect, it } from 'vitest';

import { joinSummary, summaryOfNames } from './summary';

describe('summaryOfNames', () => {
  it('대상이 하나면 그 이름만 적는다', () => {
    expect(summaryOfNames(['LOT-1'])).toBe('LOT-1');
  });

  it('여럿이면 첫 이름과 나머지 건수를 적는다', () => {
    expect(summaryOfNames(['LOT-1', 'LOT-2', 'LOT-3'])).toBe('LOT-1 외 2건');
  });

  /* 번호 조회가 덜 된 채 보낸 기록 - 이름이 없어도 몇 건인지는 남긴다. */
  it('이름을 모르면 건수만 적는다', () => {
    expect(summaryOfNames(['', ''])).toBe('2건');
  });

  it('대상이 없으면 싣지 않는다', () => {
    expect(summaryOfNames([])).toBeUndefined();
  });
});

describe('joinSummary', () => {
  it('빈 조각은 빼고 띄어 잇는다', () => {
    expect(joinSummary('LOT-1', undefined, '', '80')).toBe('LOT-1 80');
  });

  it('남는 조각이 없으면 싣지 않는다', () => {
    expect(joinSummary(undefined, '', null)).toBeUndefined();
  });
});
