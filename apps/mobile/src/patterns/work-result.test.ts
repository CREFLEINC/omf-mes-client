import { describe, expect, it } from 'vitest';

import { workedItemsText, type WorkedLine } from './work-result';

const line = (overrides: Partial<WorkedLine> = {}): WorkedLine => ({
  itemId: 1,
  itemCode: 'ABC-123',
  qty: 1200,
  uom: 'EA',
  ...overrides,
});

describe('처리한 품목 문구', () => {
  it('한 품목이면 여러 LOT 의 수량을 더해 보인다', () => {
    expect(workedItemsText([line(), line({ qty: 300.5 })])).toBe('ABC-123 1,500.5\u00a0EA');
  });

  it('여러 품목이면 첫 품목과 나머지 품목 수를 보인다', () => {
    expect(workedItemsText([line(), line({ itemId: 2, itemCode: 'ABC-124' }), line()])).toBe(
      'ABC-123 외 1품목',
    );
  });

  it('품목코드를 아직 모르는 품목도 품목 수에 넣는다', () => {
    expect(workedItemsText([line({ itemId: 2, itemCode: '' }), line()])).toBe('ABC-123 외 1품목');
  });

  it('단위가 섞이면 수량을 더하지 않는다', () => {
    expect(workedItemsText([line(), line({ uom: 'KG' })])).toBe('ABC-123');
  });

  it('처리한 줄이 없거나 품목코드를 모르면 비운다', () => {
    expect(workedItemsText([])).toBe('');
    expect(workedItemsText([line({ itemCode: '' })])).toBe('');
  });
});
