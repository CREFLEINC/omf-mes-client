import { describe, expect, it } from 'vitest';

import { canSubmit, looksUnusual } from './worker-no';

describe('canSubmit — 길이가 1 이상이면 누른다', () => {
  it('한 글자만 있어도 누를 수 있다', () => {
    expect(canSubmit('9')).toBe(true);
  });

  it('비어 있으면 누를 수 없다', () => {
    expect(canSubmit('')).toBe(false);
    expect(canSubmit('   ')).toBe(false);
  });

  it('자릿수가 달라도 누를 수 있다', () => {
    expect(canSubmit('90028')).toBe(true);
    expect(canSubmit('9000281')).toBe(true);
  });
});

describe('looksUnusual — 경고를 띄울지만 정한다', () => {
  it('6자리 숫자는 평범하다', () => {
    expect(looksUnusual('900028')).toBe(false);
  });

  it('자릿수가 다르면 경고한다', () => {
    expect(looksUnusual('90028')).toBe(true);
    expect(looksUnusual('9000281')).toBe(true);
  });

  it('숫자가 아닌 값이 섞이면 경고한다', () => {
    expect(looksUnusual('90002A')).toBe(true);
  });

  it('비어 있으면 경고하지 않는다', () => {
    expect(looksUnusual('')).toBe(false);
  });
});
