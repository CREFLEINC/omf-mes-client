import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import {
  BATCH_FIELDS,
  LINE_LOT_MAX,
  MAX_BATCH_LINES,
  appendRows,
  cellsIn,
  checkRow,
  fillDownCells,
  filledRows,
  lastFilledIndex,
  rangeOf,
  sameCells,
  tileCells,
  toClipboard,
  isGridPaste,
  newRow,
  parseLotType,
  pasteInto,
  splitClipboard,
  toBatchLine,
  lotUnitOf,
  splitByDefaultLot,
  withMasterLotType,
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

describe('splitByDefaultLot', () => {
  const terminal = {
    itemTypeCode: 'SUBSIDIARY_MATERIAL',
    packageUomCode: 'BAG',
    packageCount: 10,
    lotSize: 50000,
  };
  const row = (values: Partial<Record<(typeof BATCH_FIELDS)[number], string>> = {}) =>
    newRow({ itemCode: 'AD-1', warehouseCode: 'WH32', quantity: '425,000', ...values });
  const shape = (rows: ReturnType<typeof splitByDefaultLot>) =>
    rows.map((line) => [line.quantity, line.packageUomCode, line.packageCount]);

  it('기준 크기 LOT 들은 한 줄로 합치고 남는 양만 잔량 줄로 따로 둔다', () => {
    const given = row();
    const split = splitByDefaultLot(given, terminal);
    expect(shape(split)).toEqual([
      ['400000', 'BAG', '80'],
      ['25000', 'BAG', '5'],
    ]);
    expect(split[0]?.key).toBe(given.key);
    expect(new Set(split.map((line) => line.key)).size).toBe(2);
    expect(split.every((line) => line.warehouseCode === 'WH32')).toBe(true);
  });

  it('기준 크기로 나누어떨어지면 잔량 줄 없이 한 줄이다', () => {
    expect(shape(splitByDefaultLot(row({ quantity: '100,000' }), terminal))).toEqual([
      ['100000', 'BAG', '20'],
    ]);
  });

  it('잔량이 포장 하나보다 적거나 나누어떨어지지 않으면 올림한 포장 수로 고르게 나눈다', () => {
    expect(shape(splitByDefaultLot(row({ quantity: '52,500' }), terminal))).toEqual([
      ['50000', 'BAG', '10'],
      ['2500', 'BAG', '1'],
    ]);
    expect(shape(splitByDefaultLot(row({ quantity: '7' }), terminal))).toEqual([['7', 'BAG', '1']]);
  });

  it('한 줄 LOT 이 상한을 넘으면 상한마다 줄을 나누고, 봉지마다 LOT 을 만드는 창고는 봉지 수로 센다', () => {
    const many = row({ quantity: String(50000 * (LINE_LOT_MAX + 50) + 100) });
    expect(shape(splitByDefaultLot(many, terminal))).toEqual([
      [String(50000 * LINE_LOT_MAX), 'BAG', String(10 * LINE_LOT_MAX)],
      ['2500000', 'BAG', '500'],
      ['100', 'BAG', '1'],
    ]);
    const bagged = splitByDefaultLot(many, terminal, 'PACKAGE');
    const perLine = LINE_LOT_MAX / 10;
    expect(bagged).toHaveLength(Math.ceil((LINE_LOT_MAX + 50) / perLine) + 1);
    expect(shape(bagged)[0]).toEqual([String(50000 * perLine), 'BAG', String(LINE_LOT_MAX)]);
    expect(bagged.every((line) => Number(line.packageCount) <= LINE_LOT_MAX)).toBe(true);
  });

  it('자재창고에 넣는 줄은 나누지 않고 소포장 수만 채운다', () => {
    const given = row();
    const kept = splitByDefaultLot(given, terminal, 'LINE');
    expect(shape(kept)).toEqual([['425,000', 'BAG', '85']]);
    expect(kept[0]?.key).toBe(given.key);
    expect(shape(splitByDefaultLot(row({ quantity: '52,500' }), terminal, 'LINE'))).toEqual([
      ['52,500', '', ''],
    ]);
    expect(shape(splitByDefaultLot(row({ quantity: '7' }), terminal, 'LINE'))).toEqual([
      ['7', 'BAG', '1'],
    ]);
    expect(
      shape(splitByDefaultLot(row(), { ...terminal, lotSize: 100, packageCount: 3 }, 'LINE')),
    ).toEqual([['425,000', '', '']]);
  });

  it('LOT 단위는 생산창고는 소포장, 자재창고는 줄, 박스마다 번호를 매기는 품목과 그 밖의 창고는 박스다', () => {
    expect(lotUnitOf('PRODUCTION', false)).toBe('PACKAGE');
    expect(lotUnitOf('PRODUCTION', true)).toBe('PACKAGE');
    expect(lotUnitOf('MATERIAL', false)).toBe('LINE');
    expect(lotUnitOf('MATERIAL', true)).toBe('BOX');
    expect(lotUnitOf('FINISHED_GOODS', false)).toBe('BOX');
    expect(lotUnitOf(undefined, false)).toBe('BOX');
  });

  it('LOT 기본크기가 없으면 한 줄에 LOT 당 포장 수만 채운다', () => {
    const noLot = { ...terminal, lotSize: null };
    expect(shape(splitByDefaultLot(row(), noLot))).toEqual([['425,000', 'BAG', '10']]);
    expect(shape(splitByDefaultLot(row({ quantity: '7' }), noLot))).toEqual([['7', '', '']]);
  });

  it('포장 칸이 적혀 있거나 기본 포장이 없거나 수량이 틀리면 그대로 둔다', () => {
    const given = row({ packageCount: '5' });
    expect(splitByDefaultLot(given, terminal)).toEqual([given]);
    const plain = row();
    expect(splitByDefaultLot(plain, { ...terminal, packageUomCode: null })).toEqual([plain]);
    const empty = row({ quantity: '' });
    expect(splitByDefaultLot(empty, terminal)).toEqual([empty]);
  });

  it('생산 LOT 로 들어가는 줄은 나누지 않고, 반제품은 자재 LOT 를 고른 줄만 나눈다', () => {
    const finished = row();
    expect(splitByDefaultLot(finished, { ...terminal, itemTypeCode: 'FINISHED' })).toEqual([
      finished,
    ]);
    const semi = { ...terminal, itemTypeCode: 'SEMI_FINISHED' };
    const unchosen = row();
    expect(splitByDefaultLot(unchosen, semi)).toEqual([unchosen]);
    expect(splitByDefaultLot(row({ lotTypeCode: '자재' }), semi)).toHaveLength(2);
  });
});

describe('withMasterLotType', () => {
  const lotTypes = messages.stockDirectRegistration.batch.lotTypeValues;
  const blank = newRow({ itemCode: 'X-1', quantity: '10' });

  it('LOT 종류가 비면 품목 유형으로 하나로 정해지는 LOT 종류를 채운다', () => {
    expect(withMasterLotType(blank, 'RAW_MATERIAL').lotTypeCode).toBe(lotTypes.MATERIAL);
    expect(withMasterLotType(blank, 'MERCHANDISE').lotTypeCode).toBe(lotTypes.MATERIAL);
    expect(withMasterLotType(blank, 'FINISHED').lotTypeCode).toBe(lotTypes.PRODUCTION);
  });

  it('반제품처럼 고를 수 있는 품목이나 이미 적힌 LOT 종류는 그대로 둔다', () => {
    expect(withMasterLotType(blank, 'SEMI_FINISHED')).toBe(blank);
    const given = newRow({ itemCode: 'X-1', lotTypeCode: '생산' });
    expect(withMasterLotType(given, 'RAW_MATERIAL')).toBe(given);
  });
});

describe('칸 범위', () => {
  const range = rangeOf({ row: 3, field: 2 }, { row: 0, field: 1 });

  it('두 꼭짓점을 어느 쪽에서 잡아도 같은 범위다', () => {
    expect(range).toEqual({ top: 0, left: 1, bottom: 3, right: 2 });
  });

  it('범위가 붙여 넣는 묶음의 배수면 묶음을 되풀이해 채우고, 아니면 묶음 그대로 둔다', () => {
    expect(tileCells([['WH11']], range)).toEqual([
      ['WH11', 'WH11'],
      ['WH11', 'WH11'],
      ['WH11', 'WH11'],
      ['WH11', 'WH11'],
    ]);
    expect(tileCells([['A'], ['B']], range)).toEqual([
      ['A', 'A'],
      ['B', 'B'],
      ['A', 'A'],
      ['B', 'B'],
    ]);
    expect(tileCells([['A'], ['B'], ['C']], range)).toEqual([['A'], ['B'], ['C']]);
    expect(tileCells([], range)).toEqual([]);
  });

  it('같은 값 채우기 · 지우기는 범위 크기만큼 만든다', () => {
    expect(sameCells({ top: 1, left: 0, bottom: 2, right: 2 }, '')).toEqual([
      ['', '', ''],
      ['', '', ''],
    ]);
  });

  it('고른 칸을 탭 · 줄바꿈으로 엮어 엑셀에 붙일 수 있게 한다', () => {
    const rows = [
      newRow({ itemCode: 'RM-1', warehouseCode: 'WH11' }),
      newRow({ itemCode: 'RM-2', warehouseCode: 'WH12' }),
    ];
    const cells = cellsIn(rows, rangeOf({ row: 0, field: 0 }, { row: 1, field: 2 }));
    expect(cells).toEqual([
      ['RM-1', '', 'WH11'],
      ['RM-2', '', 'WH12'],
    ]);
    expect(toClipboard(cells)).toBe('RM-1\t\tWH11\nRM-2\t\tWH12');
  });

  it('아래로 채우기는 범위 맨 윗줄을 아랫줄에 쓰고, 한 칸이면 바로 윗줄 값을 가져온다', () => {
    const rows = [
      newRow({ warehouseCode: 'WH11', locationCode: 'A' }),
      newRow({ warehouseCode: 'WH12' }),
      newRow(),
    ];
    const warehouse = BATCH_FIELDS.indexOf('warehouseCode');
    expect(
      fillDownCells(rows, rangeOf({ row: 0, field: warehouse }, { row: 2, field: warehouse + 1 })),
    ).toEqual({
      at: { row: 1, field: warehouse },
      cells: [
        ['WH11', 'A'],
        ['WH11', 'A'],
      ],
    });
    expect(
      fillDownCells(rows, rangeOf({ row: 1, field: warehouse }, { row: 1, field: warehouse })),
    ).toEqual({ at: { row: 1, field: warehouse }, cells: [['WH11']] });
    expect(
      fillDownCells(rows, rangeOf({ row: 0, field: warehouse }, { row: 0, field: warehouse })),
    ).toBeNull();
  });

  it('마지막으로 채운 줄을 찾는다', () => {
    expect(lastFilledIndex([newRow({ itemCode: 'A' }), newRow({ itemCode: 'B' }), newRow()])).toBe(
      1,
    );
    expect(lastFilledIndex([newRow()])).toBe(-1);
  });
});
