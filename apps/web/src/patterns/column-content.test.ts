import { describe, expect, it } from 'vitest';

import { type ColumnNeed, contentVars, contentWidths } from './column-content';

const need = (part: Partial<ColumnNeed>): ColumnNeed => ({
  base: 100,
  override: undefined,
  content: 0,
  head: 60,
  keep: false,
  ...part,
});

describe('contentWidths', () => {
  it('값이 정한 폭보다 길면 값에 맞춰 넓힌다', () => {
    expect(contentWidths([need({ content: 180 }), need({ content: 50 })], 400)).toEqual([180, 100]);
  });

  it('자리가 모자라면 값이 짧은 열부터 줄이고 값은 자르지 않는다', () => {
    expect(contentWidths([need({ content: 180 }), need({ content: 50 })], 250)).toEqual([180, 70]);
    expect(contentWidths([need({ content: 180 }), need({ content: 50 })], 100)).toEqual([180, 60]);
  });

  it('사용자가 저장한 폭과 단추가 든 열은 줄이지 않는다', () => {
    expect(contentWidths([need({ override: 90, content: 300 }), need({ keep: true })], 50)).toEqual(
      [90, 100],
    );
  });
});

describe('contentVars', () => {
  it('가장 긴 폭 없는 열이 남는 폭을 받고 나머지는 값과 몫을 더한다', () => {
    const vars = contentVars(
      [need({ base: null, content: 300 }), need({ base: null, content: 80 })],
      520,
      48,
    );
    expect(vars.has('--col-w-0')).toBe(false);
    expect(vars.get('--col-w-1')).toBe('170px');
    expect(vars.get('--list-table-content')).toBe('468px');
  });

  it('잰 줄이 없으면 아무것도 넣지 않는다', () => {
    expect(contentVars([], 500, 0).size).toBe(0);
  });
});
