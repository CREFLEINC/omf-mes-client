import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import {
  EMPTY_LINE_DRAFT,
  hasAnyLineDraftValue,
  isLineSelected,
  parseDisposalQty,
  readDraftQty,
  setDraftQty,
  toggleLineSelection,
} from './line-draft';

const t = messages.disposalIssue;

const LINE_A = 9401;
const LINE_B = 9402;

describe('parseDisposalQty', () => {
  it.each(['', '   ', '\t'])('빈 칸·공백만은 미입력이다 (%j)', (raw) => {
    expect(parseDisposalQty(raw)).toEqual({ kind: 'empty' });
  });

  it.each([
    ['1', 1],
    ['100', 100],
    ['0.5', 0.5],
    ['  12  ', 12],
    ['1e3', 1000],
  ])('숫자를 읽는다 (%j)', (raw, value) => {
    expect(parseDisposalQty(raw)).toEqual({ kind: 'qty', value });
  });

  it.each(['0', '0.0', '-1', '-0.5'])('0과 음수를 막는다 (%j)', (raw) => {
    expect(parseDisposalQty(raw)).toEqual({
      kind: 'invalid',
      message: t.errors.qtyNotPositive,
    });
  });

  it.each(['Infinity', '-Infinity', '가나다', '1개', 'NaN'])(
    '숫자가 아닌 값을 막는다 (%j)',
    (raw) => {
      expect(parseDisposalQty(raw)).toEqual({
        kind: 'invalid',
        message: t.errors.qtyNotNumber,
      });
    },
  );
});

describe('readDraftQty', () => {
  it('초안에 없는 줄은 빈 칸이다', () => {
    expect(readDraftQty(EMPTY_LINE_DRAFT, LINE_A)).toBe('');
  });

  it('친 글자를 그대로 낸다', () => {
    expect(readDraftQty(setDraftQty(EMPTY_LINE_DRAFT, LINE_A, '0.'), LINE_A)).toBe('0.');
  });
});

describe('setDraftQty', () => {
  it('앞 초안을 고치지 않고 새 초안을 만든다', () => {
    const first = setDraftQty(EMPTY_LINE_DRAFT, LINE_A, '5');
    const second = setDraftQty(first, LINE_B, '7');

    expect(readDraftQty(first, LINE_B)).toBe('');
    expect(readDraftQty(second, LINE_A)).toBe('5');
    expect(second).not.toBe(first);
  });
});

describe('toggleLineSelection', () => {
  it('고르고 다시 누르면 풀린다', () => {
    const picked = toggleLineSelection(EMPTY_LINE_DRAFT, LINE_A);

    expect(isLineSelected(picked, LINE_A)).toBe(true);
    expect(isLineSelected(toggleLineSelection(picked, LINE_A), LINE_A)).toBe(false);
  });

  it('선택을 풀어도 친 수량은 남는다', () => {
    const draft = toggleLineSelection(setDraftQty(EMPTY_LINE_DRAFT, LINE_A, '5'), LINE_A);

    expect(readDraftQty(toggleLineSelection(draft, LINE_A), LINE_A)).toBe('5');
  });

  it('앞 초안을 고치지 않는다', () => {
    const picked = toggleLineSelection(EMPTY_LINE_DRAFT, LINE_A);

    expect(isLineSelected(EMPTY_LINE_DRAFT, LINE_A)).toBe(false);
    expect(picked).not.toBe(EMPTY_LINE_DRAFT);
  });
});

describe('hasAnyLineDraftValue', () => {
  it('빈 초안에는 버릴 것이 없다', () => {
    expect(hasAnyLineDraftValue(EMPTY_LINE_DRAFT)).toBe(false);
  });

  it('고른 줄만 있어도, 친 수량만 있어도 버릴 것이 있다', () => {
    expect(hasAnyLineDraftValue(toggleLineSelection(EMPTY_LINE_DRAFT, LINE_A))).toBe(true);
    expect(hasAnyLineDraftValue(setDraftQty(EMPTY_LINE_DRAFT, LINE_A, '5'))).toBe(true);
  });

  it('빈 글자로 되돌린 칸은 세지 않는다', () => {
    expect(hasAnyLineDraftValue(setDraftQty(EMPTY_LINE_DRAFT, LINE_A, ''))).toBe(false);
  });
});
