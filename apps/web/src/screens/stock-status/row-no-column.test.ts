import { describe, expect, it } from 'vitest';

import { rowNoColumn, rowsBeforePage } from './row-no-column';

describe('rowNoColumn', () => {
  it('둘째 쪽의 번호는 앞 쪽에 이어서 매긴다', () => {
    const rows = [{ id: 'a' }, { id: 'b' }];
    const column = rowNoColumn(rows, rowsBeforePage({ page: 2, size: 100 }));

    expect(rows.map((row) => column.render?.(row, 0))).toEqual(['101', '102']);
  });
});
