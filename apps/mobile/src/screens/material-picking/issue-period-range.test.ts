import { describe, expect, it } from 'vitest';

import { endAt, startAt } from './issue-period-range';

describe('출고 내역 기간', () => {
  it('시작일을 바꾸면 종료일이 앞서거나 31일을 넘지 않게 맞춘다', () => {
    expect(startAt({ from: 6, to: 0 }, 3)).toEqual({ from: 3, to: 0 });
    expect(startAt({ from: 9, to: 5 }, 2)).toEqual({ from: 2, to: 2 });
    expect(startAt({ from: 6, to: 0 }, 60)).toEqual({ from: 60, to: 30 });
  });

  it('종료일을 바꾸면 시작일이 늦거나 31일을 넘지 않게 맞춘다', () => {
    expect(endAt({ from: 6, to: 0 }, 2)).toEqual({ from: 6, to: 2 });
    expect(endAt({ from: 2, to: 0 }, 10)).toEqual({ from: 10, to: 10 });
    expect(endAt({ from: 60, to: 40 }, 0)).toEqual({ from: 30, to: 0 });
  });
});
