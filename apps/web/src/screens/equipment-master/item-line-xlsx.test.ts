import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';

import { toImportLine } from './item-line-import-rows';
import { fillTemplate, readImportRows } from './item-line-xlsx';

const workbookOf = (rows: ExcelJS.CellValue[][]): ExcelJS.Workbook => {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('생산 품목');
  rows.forEach((values, index) => {
    sheet.getRow(index + 1).values = values;
  });
  return workbook;
};

describe('readImportRows', () => {
  it('양식 제목으로 칸을 찾고 빈 행은 건너뛴다', () => {
    const rows = readImportRows(
      workbookOf([
        ['비고', '품목코드', '생산라인 코드', '기본 생산라인', '우선순위', '사용'],
        ['첫 줄', 'A3EPWY2', 'OP1', 'Y', 100, 'Y'],
        [],
        ['', 'A4F4WY2', 'PP2', '', '', ''],
      ]),
    );

    expect(rows).toEqual([
      {
        rowNo: 2,
        values: {
          lineCode: 'OP1',
          itemCode: 'A3EPWY2',
          isDefault: 'Y',
          priorityNo: '100',
          isActive: 'Y',
          remarks: '첫 줄',
        },
        unreadable: [],
      },
      {
        rowNo: 4,
        values: {
          lineCode: 'PP2',
          itemCode: 'A4F4WY2',
          isDefault: '',
          priorityNo: '',
          isActive: '',
          remarks: '',
        },
        unreadable: [],
      },
    ]);
  });

  it('베트남어 양식 제목도 읽는다', () => {
    const rows = readImportRows(
      workbookOf([
        ['Mã dây chuyền', 'Mã mặt hàng'],
        ['OP3', 'S511WY1'],
      ]),
    );

    expect(rows?.[0]?.values.lineCode).toBe('OP3');
    expect(rows?.[0]?.values.itemCode).toBe('S511WY1');
  });

  it('기본 생산라인 · 우선순위 · 사용을 읽지 못하면 그 칸을 표시한다', () => {
    const rows = readImportRows(
      workbookOf([
        ['생산라인 코드', '품목코드', '기본 생산라인', '우선순위', '사용'],
        ['OP1', 'A3EPWY2', '아마', '1.5', '사용'],
      ]),
    );

    expect(rows?.[0]?.unreadable).toEqual(['isDefault', 'priorityNo']);
  });

  it('생산라인 코드나 품목코드 제목이 없으면 읽지 못한다', () => {
    expect(readImportRows(workbookOf([['품목코드', '비고']]))).toBeNull();
  });

  it('내려받은 양식을 그대로 다시 읽을 수 있다', () => {
    const workbook = fillTemplate(new ExcelJS.Workbook());
    workbook.worksheets[0]?.addRow(['OP2', 'AAR5WY1', 'N', 200, 'N', '']);

    expect(readImportRows(workbook)?.[0]?.values).toEqual({
      lineCode: 'OP2',
      itemCode: 'AAR5WY1',
      isDefault: 'N',
      priorityNo: '200',
      isActive: 'N',
      remarks: '',
    });
  });
});

describe('toImportLine', () => {
  it('빈 칸은 null 로 보내 서버가 그대로 두게 한다', () => {
    expect(
      toImportLine({
        rowNo: 2,
        values: {
          lineCode: ' OP1 ',
          itemCode: 'A3EPWY2',
          isDefault: 'y',
          priorityNo: '',
          isActive: 'N',
          remarks: '',
        },
        unreadable: [],
      }),
    ).toEqual({
      lineCode: 'OP1',
      itemCode: 'A3EPWY2',
      isDefault: true,
      priorityNo: null,
      isActive: false,
      remarks: null,
    });
  });
});
