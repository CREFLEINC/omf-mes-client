import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import { effectiveResponse, makeMold } from './fixtures';
import {
  appliedRatio,
  cavityMismatch,
  cavityOf,
  matchedScopeText,
  parseQuantity,
  shotCount,
} from './preview';

const t = messages.shotConversion.preview;

describe('생산 수량 읽기', () => {
  it('수로 읽는다', () => {
    expect(parseQuantity('500')).toBe(500);
  });

  it('빈 칸은 셀 수 없다', () => {
    expect(parseQuantity('')).toBeNull();
    expect(parseQuantity('   ')).toBeNull();
  });

  it('수가 아니면 셀 수 없다', () => {
    expect(parseQuantity('오백')).toBeNull();
  });

  it('0 이하는 셀 수 없다', () => {
    expect(parseQuantity('0')).toBeNull();
    expect(parseQuantity('-5')).toBeNull();
  });
});

describe('적용 비율', () => {
  it('맞는 정책이 있으면 그 값이다', () => {
    expect(appliedRatio(effectiveResponse())).toBe(0.25);
  });

  it('맞는 정책이 없으면 없음이다', () => {
    expect(appliedRatio(effectiveResponse({ resolved: false, valueNumeric: null }))).toBeNull();
  });

  it('맞지 않았다면 값이 실려 와도 쓰지 않는다', () => {
    expect(appliedRatio(effectiveResponse({ resolved: false, valueNumeric: 1 }))).toBeNull();
  });

  it('아직 묻지 않았으면 없음이다', () => {
    expect(appliedRatio(null)).toBeNull();
  });

  it('맞았는데 값이 비었으면 없음이다', () => {
    expect(appliedRatio(effectiveResponse({ valueNumeric: null }))).toBeNull();
  });
});

describe('이긴 축', () => {
  it('아는 값은 사람 말로 옮긴다', () => {
    expect(matchedScopeText(effectiveResponse({ matchedScopeCode: 'ITEM' }))).toBe('품목');
    expect(matchedScopeText(effectiveResponse({ matchedScopeCode: 'ALL' }))).toBe('전체');
  });

  it('모르는 값은 그대로 둔다', () => {
    const unknownScope = 'ZONE' as unknown as NonNullable<
      ReturnType<typeof effectiveResponse>['matchedScopeCode']
    >;

    expect(matchedScopeText(effectiveResponse({ matchedScopeCode: unknownScope }))).toBe('ZONE');
  });

  it('맞지 않았으면 없음이다', () => {
    expect(matchedScopeText(effectiveResponse({ matchedScopeCode: null }))).toBeNull();
    expect(matchedScopeText(null)).toBeNull();
  });
});

describe('타발수', () => {
  it('수량과 비율을 곱한다', () => {
    expect(shotCount(500, 0.25)).toBe(125);
  });

  it('소수가 나오면 소수로 둔다', () => {
    expect(shotCount(10, 0.33)).toBeCloseTo(3.3, 10);
  });

  it('하나라도 없으면 셀 수 없다', () => {
    expect(shotCount(null, 0.25)).toBeNull();
    expect(shotCount(500, null)).toBeNull();
  });
});

describe('캐비티 수와 비율이 맞는가', () => {
  it('맞으면 아무 말도 하지 않는다', () => {
    expect(cavityMismatch(4, 0.25)).toBeNull();
    expect(cavityMismatch(1, 1)).toBeNull();
  });

  it('저장 자릿수로 잘린 값도 같은 것으로 본다', () => {
    expect(cavityMismatch(3, 0.333333)).toBeNull();
    expect(cavityMismatch(6, 0.166667)).toBeNull();
    expect(cavityMismatch(7, 0.142857)).toBeNull();
  });

  it('계산값 그대로여도 같은 것으로 본다', () => {
    expect(cavityMismatch(3, 1 / 3)).toBeNull();
  });

  it('저장 자릿수 안에서 다르면 알린다', () => {
    expect(cavityMismatch(3, 0.33)).toBe(t.cavityMismatch(3, '0.333333'));
  });

  it('어긋나면 기대값을 담아 알린다', () => {
    expect(cavityMismatch(4, 1)).toBe(t.cavityMismatch(4, '0.25'));
  });

  it('견줄 것이 없으면 말하지 않는다', () => {
    expect(cavityMismatch(null, 0.25)).toBeNull();
    expect(cavityMismatch(4, null)).toBeNull();
  });
});

describe('캐비티 수', () => {
  it('고른 툴의 값이다', () => {
    expect(cavityOf(makeMold(7001, 'MLD-0207', 4))).toBe(4);
  });

  it('툴을 고르지 않았으면 없음이다', () => {
    expect(cavityOf(null)).toBeNull();
  });
});
