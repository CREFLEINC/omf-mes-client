import { describe, expect, it } from 'vitest';

import { sortRowsByItemCode, sortStateOf, worklistOrderOf } from './worklist-sort';

const rows = ['B-200', '', 'A-10', 'A-9'].map((itemCode, index) => ({ itemCode, index }));
const codes = (sorted: readonly { itemCode: string }[]) => sorted.map((row) => row.itemCode);

describe('작업계획 목록 정렬', () => {
  it('품목코드 오름차순 · 내림차순으로 줄을 정렬하고 코드를 아직 모르는 줄은 늘 끝에 둔다', () => {
    expect(codes(sortRowsByItemCode(rows, 'itemCodeAsc'))).toEqual(['A-9', 'A-10', 'B-200', '']);
    expect(codes(sortRowsByItemCode(rows, 'itemCodeDesc'))).toEqual(['B-200', 'A-10', 'A-9', '']);
  });

  it('품목코드 정렬이 아니면 서버가 준 차례 그대로다', () => {
    for (const order of ['received', 'newest', 'oldest'] as const)
      expect(sortRowsByItemCode(rows, order)).toBe(rows);
  });

  it('열 머리 정렬 상태와 주소 정렬 값은 서로 오간다', () => {
    for (const order of ['received', 'newest', 'oldest', 'itemCodeAsc', 'itemCodeDesc'] as const)
      expect(worklistOrderOf(sortStateOf(order))).toBe(order);
  });
});
