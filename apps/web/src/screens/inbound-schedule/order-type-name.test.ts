import { describe, expect, it } from 'vitest';

import { shortOrderTypeName } from './order-table';

describe('shortOrderTypeName', () => {
  it.each([
    ['내자발주(DOMESTIC P/O)', '내자발주'],
    ['내자발주(외화)(Domestic PO(F/Currency)', '내자발주(외화)'],
    ['외자발주(직수입)(IMPORT P/O)', '외자발주(직수입)'],
    ['자재대여(입고)Material Borrowing(Receipt)', '자재대여(입고)'],
    ['전월임가공반품출고-대금정산 (SUBCONTRACT RETURN REFUND)', '전월임가공반품출고-대금정산'],
    ['무환위탁임가공', '무환위탁임가공'],
    ['Stock Transfer Order', 'Stock Transfer Order'],
    ['Đơn mua nội địa', 'Đơn mua nội địa'],
  ])('%s → %s', (name, short) => {
    expect(shortOrderTypeName(name)).toBe(short);
  });
});
