import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';

import { matchesImportSearch, toImportLine } from './order-import-rows';
import { readImportSheet } from './order-import-xlsx';

const TITLES = [
  '착수예정일',
  '제조오더번호',
  '품목',
  '품목명',
  '오더수량',
  '생산수량',
  '실적잔량',
  '완료예정일',
  '오더단위',
  '오더상태',
  '공정',
  'Milestone',
  '공정',
];

const erpSheet = (workbook: ExcelJS.Workbook, name = 'ERP생산오더샘플'): ExcelJS.Worksheet => {
  const sheet = workbook.addWorksheet(name);
  sheet.getRow(1).values = ['생산 실적 등록'];
  sheet.getRow(4).values = ['공장', 'PL13', 'OA PLANT', '착수예정일', '2026/07/13', '2026/07/18'];
  sheet.getRow(5).values = ['품목', '', '', '제조오더번호', '', ''];
  sheet.getRow(10).values = TITLES;
  return sheet;
};

const reload = async (workbook: ExcelJS.Workbook): Promise<ExcelJS.Workbook> => {
  const reloaded = new ExcelJS.Workbook();
  await reloaded.xlsx.load(await workbook.xlsx.writeBuffer());
  return reloaded;
};

describe('ERP W/O 엑셀 읽기', () => {
  it('제목 줄을 이름으로 찾고, 조회 조건 자리의 같은 낱말에는 속지 않는다', async () => {
    const workbook = new ExcelJS.Workbook();
    workbook.addWorksheet('흐름도').getRow(1).values = ['공정', '설비'];
    const sheet = erpSheet(workbook);
    sheet.getRow(11).values = [
      new Date(Date.UTC(2026, 6, 13)),
      'PD260704000024',
      'ITEM-A',
      '제품 A',
      66,
      0,
      66,
      new Date(Date.UTC(2026, 6, 14)),
      'EA',
      'Release',
      '010',
      'Y',
      '',
    ];
    sheet.getRow(12).values = [
      '2026/07/15',
      'PD260711000010',
      'ITEM-B',
      '제품 B',
      '1,250.5',
      '0',
      21,
      46218,
      'EA',
      'Release',
      1,
      'Y',
      '',
    ];

    const read = readImportSheet(await reload(workbook));

    expect(read?.sheetName).toBe('ERP생산오더샘플');
    expect(read?.rows).toEqual([
      {
        rowNo: 11,
        itemName: '제품 A',
        unreadable: [],
        values: {
          productionOrderNo: 'PD260704000024',
          itemCode: 'ITEM-A',
          orderQty: '66',
          uomCode: 'EA',
          plannedStartDate: '2026-07-13',
          dueDate: '2026-07-14',
          operationNo: '010',
          orderStatus: 'Release',
          producedQty: '0',
        },
      },
      {
        rowNo: 12,
        itemName: '제품 B',
        unreadable: [],
        values: {
          productionOrderNo: 'PD260711000010',
          itemCode: 'ITEM-B',
          orderQty: '1250.5',
          uomCode: 'EA',
          plannedStartDate: '2026-07-15',
          dueDate: '2026-07-15',
          operationNo: '1',
          orderStatus: 'Release',
          producedQty: '0',
        },
      },
    ]);
  });

  it('「공정」이 두 번 나오면 값이 있는 앞쪽 열을 쓴다', async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = erpSheet(workbook);
    sheet.getRow(11).values = [
      '',
      'PD-1',
      'ITEM-A',
      '',
      1,
      0,
      1,
      '',
      'EA',
      'Release',
      '010',
      'Y',
      '020',
    ];
    sheet.getRow(12).values = [
      '',
      'PD-2',
      'ITEM-A',
      '',
      1,
      0,
      1,
      '',
      'EA',
      'Release',
      '',
      'Y',
      '030',
    ];

    const rows = readImportSheet(await reload(workbook))?.rows ?? [];

    expect(rows.map((row) => row.values.operationNo)).toEqual(['010', '030']);
  });

  it('읽지 못한 수량 · 날짜는 그 칸을 표시하고, 번호와 품목이 모두 빈 줄은 건너뛴다', async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = erpSheet(workbook);
    sheet.getRow(11).values = [
      '7월 13일',
      'PD-1',
      'ITEM-A',
      '',
      '백 개',
      0,
      '',
      '2026-02-30',
      'EA',
    ];
    sheet.getRow(12).values = ['', '', '', '합계', 87];
    sheet.getRow(13).values = ['', 'PD-2', '', '', 5];

    const rows = readImportSheet(await reload(workbook))?.rows ?? [];

    expect(rows.map((row) => row.rowNo)).toEqual([11, 13]);
    expect(rows[0]?.unreadable).toEqual(['orderQty', 'plannedStartDate', 'dueDate']);
    expect(rows[0]?.values.orderQty).toBe('백 개');
    expect(rows[1]?.unreadable).toEqual([]);
  });

  it('제목 줄이 없는 파일은 읽지 않는다', async () => {
    const workbook = new ExcelJS.Workbook();
    workbook.addWorksheet('메모').getRow(1).values = ['품목', '수량'];

    expect(readImportSheet(await reload(workbook))).toBeNull();
  });
});

describe('ERP W/O 엑셀 줄', () => {
  const row = {
    rowNo: 11,
    itemName: '제품 A',
    unreadable: [],
    values: {
      productionOrderNo: 'PD-1',
      itemCode: 'ITEM-A',
      orderQty: '66',
      uomCode: 'EA',
      plannedStartDate: '2026-07-13',
      dueDate: '',
      operationNo: '010',
      orderStatus: 'Release',
      producedQty: '0',
    },
  };

  it('빈 칸은 null, 수량은 숫자, 공정은 글자 그대로 보내고 고른 입고 창고를 싣는다', () => {
    expect(toImportLine(row, 'WH40')).toEqual({
      productionOrderNo: 'PD-1',
      itemCode: 'ITEM-A',
      orderQty: 66,
      uomCode: 'EA',
      plannedStartDate: '2026-07-13',
      dueDate: null,
      operationNo: '010',
      storageLocationCode: 'WH40',
      orderStatus: 'Release',
      producedQty: 0,
    });
    expect(toImportLine(row, '').storageLocationCode).toBeNull();
  });

  it('번호 · 품목 코드 · 품목명으로 줄을 찾는다', () => {
    expect(matchesImportSearch(row, 'pd-1')).toBe(true);
    expect(matchesImportSearch(row, 'item-a')).toBe(true);
    expect(matchesImportSearch(row, '제품')).toBe(true);
    expect(matchesImportSearch(row, 'ITEM-B')).toBe(false);
    expect(matchesImportSearch(row, '  ')).toBe(true);
  });
});
