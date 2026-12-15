import { describe, expect, it } from 'vitest';

import { EMPTY_TARGET, targetBodyOf, targetProblemOf, toPositiveNumber } from './target-form';

const LOT = { lotId: 7, lotNo: 'L-7', itemId: 3, qty: 10, workOrderId: 9 };

describe('수동 검사 대상', () => {
  it('품목이 없으면 품목부터 막는다', () => {
    expect(targetProblemOf('IQC', EMPTY_TARGET)).toBe('item');
  });

  it('PQC 는 공정이 있어야 한다', () => {
    const target = { ...EMPTY_TARGET, itemId: 3, targetQty: '5' };
    expect(targetProblemOf('PQC', target)).toBe('process');
    expect(targetProblemOf('PQC', { ...target, processId: 2 })).toBeNull();
    expect(targetProblemOf('OQC', target)).toBeNull();
  });

  it('찾지 못한 작업지시 번호가 남아 있으면 막는다', () => {
    const target = {
      ...EMPTY_TARGET,
      itemId: 3,
      processId: 2,
      targetQty: '5',
      workOrderNo: 'WO-1',
    };
    expect(targetProblemOf('PQC', target)).toBe('workOrder');
    expect(targetProblemOf('PQC', { ...target, workOrderId: 11 })).toBeNull();
  });

  it('수량은 0보다 커야 한다', () => {
    expect(toPositiveNumber('1,200')).toBe(1200);
    expect(toPositiveNumber('0')).toBeNull();
    expect(toPositiveNumber('')).toBeNull();
    expect(targetProblemOf('IQC', { ...EMPTY_TARGET, itemId: 3, targetQty: '0' })).toBe('qty');
  });

  it('검사 종류에 맞는 연결 칸만 싣는다', () => {
    const target = {
      ...EMPTY_TARGET,
      lot: LOT,
      itemId: 3,
      processId: 2,
      workOrderId: 9,
      productionLineId: 4,
      supplierId: 5,
      targetQty: '10',
    };
    expect(targetBodyOf('PQC', target)).toEqual({
      lotId: 7,
      processId: 2,
      workOrderId: 9,
      productionLineId: 4,
    });
    expect(targetBodyOf('IQC', target)).toEqual({ lotId: 7, supplierId: 5 });
    expect(targetBodyOf('OQC', { ...target, lot: null })).toEqual({});
  });
});
