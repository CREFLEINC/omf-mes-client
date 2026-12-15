import { describe, expect, it } from 'vitest';

import {
  BATCH_FIELDS,
  MAX_BATCH_LINES,
  appendRows,
  checkRow,
  filledRows,
  isGridPaste,
  newRow,
  parseLotType,
  pasteInto,
  splitClipboard,
  toBatchLine,
  withTrailingBlank,
} from './batch-rows';

const valid = {
  itemCode: 'RM-1001',
  lotTypeCode: '',
  warehouseCode: 'WH11',
  locationCode: 'WH11-A-01-01',
  quantity: '1,000',
  manufacturedOn: '2026-12-01',
  packageUomCode: 'BAG',
  packageCount: '40',
  remarks: '',
};

describe('표 줄', () => {
  it('끝에는 늘 빈 줄 하나만 둔다', () => {
    const rows = withTrailingBlank([newRow(valid), newRow(), newRow()]);

    expect(rows).toHaveLength(2);
    expect(filledRows(rows)).toHaveLength(1);
    expect(withTrailingBlank([])).toHaveLength(1);
  });

  it('엑셀에서 복사한 글을 줄과 칸으로 나눈다', () => {
    expect(splitClipboard('RM-1\tWH11\r\nRM-2\tWH12\r\n')).toEqual([
      ['RM-1', 'WH11'],
      ['RM-2', 'WH12'],
    ]);
    expect(isGridPaste('RM-1\tWH11')).toBe(true);
    expect(isGridPaste('RM-1')).toBe(false);
    expect(isGridPaste('RM-1\n')).toBe(false);
  });

  it('붙여넣기는 고른 칸부터 오른쪽 · 아래로 채우고 모자란 줄은 늘린다', () => {
    const start = withTrailingBlank([newRow({ itemCode: 'OLD' })]);
    const { rows, dropped } = pasteInto(start, { row: 1, field: 0 }, [
      ['RM-1', '', 'WH11', 'L1', '10'],
      ['RM-2', '자재', 'WH12', 'L2', '20'],
    ]);

    expect(dropped).toBe(0);
    expect(
      rows.map((row) => [row.itemCode, row.lotTypeCode, row.warehouseCode, row.quantity]),
    ).toEqual([
      ['OLD', '', '', ''],
      ['RM-1', '', 'WH11', '10'],
      ['RM-2', '자재', 'WH12', '20'],
    ]);
  });

  it('붙여넣기는 칸 끝을 넘는 값은 버리고, 상한을 넘는 줄은 센다', () => {
    const { rows } = pasteInto([newRow()], { row: 0, field: BATCH_FIELDS.indexOf('remarks') }, [
      ['비고', '넘침'],
    ]);
    expect(rows[0]?.remarks).toBe('비고');

    const many = Array.from({ length: 3 }, () => ['X']);
    const result = pasteInto([], { row: MAX_BATCH_LINES - 1, field: 0 }, many);
    expect(result.dropped).toBe(2);
  });

  it('엑셀 줄은 채운 줄 뒤에 붙이고 상한을 넘는 만큼 버린다', () => {
    const existing = [newRow(valid), newRow()];
    const { rows, dropped } = appendRows(
      existing,
      Array.from({ length: MAX_BATCH_LINES }, () => valid),
    );

    expect(rows).toHaveLength(MAX_BATCH_LINES);
    expect(dropped).toBe(1);
  });
});

describe('줄 검사', () => {
  it('맞는 줄은 문제가 없다', () => {
    expect(checkRow(valid)).toEqual([]);
  });

  it('필수 칸 · 숫자 · 날짜를 본다', () => {
    expect(
      checkRow({ ...valid, itemCode: ' ', quantity: '0', manufacturedOn: '2026-02-30' }),
    ).toEqual([
      { field: 'itemCode', code: 'REQUIRED' },
      { field: 'quantity', code: 'NUMBER' },
      { field: 'manufacturedOn', code: 'DATE' },
    ]);
  });

  it('포장 단위와 포장 수는 함께 넣고, 수량이 포장 수로 나누어떨어져야 한다', () => {
    expect(checkRow({ ...valid, packageCount: '' })).toEqual([
      { field: 'packageCount', code: 'PAIR' },
    ]);
    expect(checkRow({ ...valid, packageUomCode: '' })).toEqual([
      { field: 'packageUomCode', code: 'PAIR' },
    ]);
    expect(checkRow({ ...valid, quantity: '300', packageCount: '7' })).toEqual([
      { field: 'packageCount', code: 'INDIVISIBLE' },
    ]);
    expect(checkRow({ ...valid, packageCount: '1.5' })).toEqual([
      { field: 'packageCount', code: 'NUMBER' },
    ]);
  });

  it('LOT 종류는 자재 · 생산을 어느 언어로 적어도 코드로 읽고, 다른 값은 막는다', () => {
    expect(['자재', '자재 LOT', 'material', 'Vật tư'].map(parseLotType)).toEqual([
      'MATERIAL',
      'MATERIAL',
      'MATERIAL',
      'MATERIAL',
    ]);
    expect(['생산', '생산(완제품)', 'PRODUCTION', 'Sản xuất'].map(parseLotType)).toEqual([
      'PRODUCTION',
      'PRODUCTION',
      'PRODUCTION',
      'PRODUCTION',
    ]);
    expect(parseLotType(' ')).toBeNull();
    expect(checkRow({ ...valid, lotTypeCode: '반제품' })).toEqual([
      { field: 'lotTypeCode', code: 'LOT_TYPE' },
    ]);
    expect(toBatchLine({ ...valid, lotTypeCode: '생산' }).lotTypeCode).toBe('PRODUCTION');
    expect(toBatchLine({ ...valid, lotTypeCode: '반제품' })).not.toHaveProperty('lotTypeCode');
  });

  it('보낼 줄은 형식이 틀린 값을 뺀다', () => {
    expect(
      toBatchLine({
        ...valid,
        quantity: '열',
        manufacturedOn: '2026-02-30',
        packageCount: '1.5',
        remarks: 'x'.repeat(501),
      }),
    ).toEqual({
      itemCode: 'RM-1001',
      warehouseCode: 'WH11',
      locationCode: 'WH11-A-01-01',
      packageUomCode: 'BAG',
    });
  });

  it('보낼 줄은 숫자를 풀고 빈 칸은 뺀다', () => {
    expect(toBatchLine({ ...valid, manufacturedOn: '', remarks: ' 메모 ' })).toEqual({
      itemCode: 'RM-1001',
      warehouseCode: 'WH11',
      locationCode: 'WH11-A-01-01',
      quantity: 1000,
      packageUomCode: 'BAG',
      packageCount: 40,
      remarks: '메모',
    });
  });
});
