import { Workbook } from 'exceljs';
import { describe, expect, it } from 'vitest';

import { fillBalanceExport } from './balance-export';
import { balance } from './fixtures';

const LOT_NO = 'M00000320261216000105QZC4A8SQPKAJU';
const source = (value: string, label: string) => ({
  entries: [{ value, label, isActive: true }],
  isError: false,
  isLoading: false,
});
const same = (code: string): string => code;

describe('fillBalanceExport', () => {
  it('LOT별 엑셀은 LOT 번호 전체와 창고, 예약과 피킹을 더한 수량을 적는다', () => {
    const sheet = fillBalanceExport(
      new Workbook(),
      [balance({ groupBy: 'LOT', lotId: 1, lotNo: LOT_NO, reservedQty: 20, pickedQty: 5 })],
      'lot',
      {
        uoms: source('9501', 'EA'),
        warehouses: source('9101', 'WH1 · 합성 창고'),
        codeNames: { quality: same, inventory: same, ownership: same, lotType: same },
      },
    ).worksheets[0];
    const values = sheet?.getRow(2).values;

    expect(values).toEqual(expect.arrayContaining([LOT_NO, 'WH1 · 합성 창고', 'EA', 25, 120]));
  });
});
