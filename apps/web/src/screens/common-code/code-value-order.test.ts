import { describe, expect, it } from 'vitest';

import { hasDuplicateDisplayOrder, sortForDisplay } from './code-value-order';
import type { CodeValue } from './code-value-types';

const row = (overrides: Partial<CodeValue> & Pick<CodeValue, 'codeValueId'>): CodeValue => ({
  codeGroupId: 1001,
  code: `SYN-CV-${String(overrides.codeValueId)}`,
  codeName: '합성 코드값',
  displayOrder: 0,
  effectiveFrom: null,
  effectiveTo: null,
  isActive: true,
  ...overrides,
});

describe('sortForDisplay', () => {
  it('정렬 순서 오름차순으로 다시 세운다', () => {
    const sorted = sortForDisplay([
      row({ codeValueId: 1, displayOrder: 30 }),
      row({ codeValueId: 2, displayOrder: 10 }),
      row({ codeValueId: 3, displayOrder: 20 }),
    ]);

    expect(sorted.map((item) => item.displayOrder)).toEqual([10, 20, 30]);
  });

  it('정렬 순서가 같으면 코드 오름차순으로 가른다 — 같은 값이 뒤섞이면 안 된다', () => {
    const sorted = sortForDisplay([
      row({ codeValueId: 1, displayOrder: 10, code: 'SYN-CV-B' }),
      row({ codeValueId: 2, displayOrder: 10, code: 'SYN-CV-A' }),
    ]);

    expect(sorted.map((item) => item.code)).toEqual(['SYN-CV-A', 'SYN-CV-B']);
  });

  it('음수와 0을 그대로 다룬다 — 계약에 하한이 없다', () => {
    const sorted = sortForDisplay([
      row({ codeValueId: 1, displayOrder: 0 }),
      row({ codeValueId: 2, displayOrder: -5 }),
      row({ codeValueId: 3, displayOrder: 3 }),
    ]);

    expect(sorted.map((item) => item.displayOrder)).toEqual([-5, 0, 3]);
  });

  it('받은 배열을 고치지 않는다', () => {
    const items = [
      row({ codeValueId: 1, displayOrder: 30 }),
      row({ codeValueId: 2, displayOrder: 10 }),
    ];

    sortForDisplay(items);

    expect(items.map((item) => item.displayOrder)).toEqual([30, 10]);
  });

  it('빈 목록도 다룬다', () => {
    expect(sortForDisplay([])).toEqual([]);
  });
});

describe('hasDuplicateDisplayOrder', () => {
  it('정렬 순서가 겹치는 행이 있으면 참이다', () => {
    expect(
      hasDuplicateDisplayOrder([
        row({ codeValueId: 1, displayOrder: 10 }),
        row({ codeValueId: 2, displayOrder: 10 }),
      ]),
    ).toBe(true);
  });

  it('전부 다르면 거짓이다', () => {
    expect(
      hasDuplicateDisplayOrder([
        row({ codeValueId: 1, displayOrder: 10 }),
        row({ codeValueId: 2, displayOrder: 20 }),
      ]),
    ).toBe(false);
  });

  it('한 건·빈 목록에서는 겹칠 것이 없다', () => {
    expect(hasDuplicateDisplayOrder([row({ codeValueId: 1 })])).toBe(false);
    expect(hasDuplicateDisplayOrder([])).toBe(false);
  });
});
