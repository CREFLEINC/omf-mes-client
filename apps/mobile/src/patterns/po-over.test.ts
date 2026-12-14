import { describe, expect, it } from 'vitest';

import { poOverQty, receivingOverQty } from './po-over';

describe('poOverQty', () => {
  it('받은 양이 열린 발주 남은 양을 넘은 만큼이고, 넘지 않으면 0', () => {
    expect(poOverQty(1200, 1000)).toBe(200);
    expect(poOverQty(1000, 1000)).toBe(0);
    expect(poOverQty(300, 1000)).toBe(0);
    expect(poOverQty(0.3, 0.1)).toBe(0.2);
  });
});

describe('receivingOverQty', () => {
  it('입하 중일 때만 잰다(마감 뒤에는 자기 배정이 빠진 값이라 견주지 않는다)', () => {
    expect(receivingOverQty({ statusCode: 'RECEIVING', receivedQty: 600, openPoQty: 500 })).toBe(
      100,
    );
    expect(receivingOverQty({ statusCode: 'RECEIVED', receivedQty: 600, openPoQty: 0 })).toBe(0);
  });
});
