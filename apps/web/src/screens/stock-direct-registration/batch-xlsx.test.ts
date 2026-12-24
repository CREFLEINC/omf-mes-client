// @vitest-environment jsdom

import { messages } from '@omf-mes/i18n';
import ExcelJS from 'exceljs';
import { afterEach, describe, expect, it } from 'vitest';

import { loadDraft, saveDraft } from './batch-draft';
import { newRow } from './batch-rows';
import { fillTemplate, readBatchRows } from './batch-xlsx';

const t = messages.stockDirectRegistration.batch;

describe('엑셀 양식', () => {
  it('양식 첫 줄은 칸 이름이고, 채운 양식을 그대로 읽는다', async () => {
    const workbook = fillTemplate(new ExcelJS.Workbook());
    const sheet = workbook.worksheets[0];
    if (sheet === undefined) throw new Error('양식 시트가 없다');

    expect(sheet.name).toBe(t.templateSheet);
    expect(sheet.getRow(1).values).toEqual([undefined, ...Object.values(t.templateHeaders)]);

    sheet.addRow([
      'RM-1001',
      '',
      'WH11',
      'WH11-A-01-01',
      1000,
      'BAG',
      40,
      new Date(Date.UTC(2026, 11, 1)),
      '',
    ]);
    sheet.addRow([]);
    sheet.addRow(['SM-2001', '자재', 'WH21', 'WH21-A-01-01', 2000, '', '', 46357, '메모']);

    const reloaded = new ExcelJS.Workbook();
    await reloaded.xlsx.load(await workbook.xlsx.writeBuffer());

    expect(readBatchRows(reloaded)).toEqual([
      {
        itemCode: 'RM-1001',
        lotTypeCode: '',
        warehouseCode: 'WH11',
        locationCode: 'WH11-A-01-01',
        quantity: '1000',
        manufacturedOn: '2026-12-01',
        packageUomCode: 'BAG',
        packageCount: '40',
        remarks: '',
      },
      {
        itemCode: 'SM-2001',
        lotTypeCode: '자재',
        warehouseCode: 'WH21',
        locationCode: 'WH21-A-01-01',
        quantity: '2000',
        manufacturedOn: '2026-12-01',
        packageUomCode: '',
        packageCount: '',
        remarks: '메모',
      },
    ]);
  });

  it('칸 차례가 달라도 머리 이름으로 찾고, 품목 코드 칸이 없으면 읽지 않는다', () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('아무 이름');
    sheet.addRow(['수량', '품목 코드', '위치 코드', '창고 코드']);
    sheet.addRow([5, 'RM-1', 'L1', 'WH11']);

    expect(readBatchRows(workbook)?.[0]).toMatchObject({
      itemCode: 'RM-1',
      warehouseCode: 'WH11',
      locationCode: 'L1',
      quantity: '5',
    });

    const other = new ExcelJS.Workbook();
    other.addWorksheet('다른 표').addRow(['이름', '수량']);
    expect(readBatchRows(other)).toBeNull();
  });
});

describe('입력 임시 보관', () => {
  afterEach(() => globalThis.localStorage.clear());

  it('메뉴 범위 · 공장마다 따로 보관하고, 비우면 지운다', () => {
    saveDraft('material', 1, {
      rows: [newRow({ itemCode: 'RM-1' }), newRow()],
      reasonCode: 'OPENING_STOCK',
      remarks: '셋업',
    });

    const restored = loadDraft('material', 1);
    expect(restored.rows.map((row) => row.itemCode)).toEqual(['RM-1', '']);
    expect(restored.remarks).toBe('셋업');
    expect(loadDraft('product', 1).rows).toHaveLength(1);

    saveDraft('material', 1, { rows: [newRow()], reasonCode: 'OPENING_STOCK', remarks: '' });
    expect(globalThis.localStorage.length).toBe(0);
  });
});
