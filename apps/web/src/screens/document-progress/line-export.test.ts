import type { DocumentProgressLine } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import { cellValueText, newWorkbook } from '../../patterns/xlsx-cell';
import {
  fillLineExport,
  lineExportFileName,
  summarizeByItem,
  type LineDocumentType,
} from './line-export';

const h = messages.documentProgress.excel.headers;

const line = (overrides: Partial<DocumentProgressLine> = {}): DocumentProgressLine => ({
  documentId: 1,
  documentNo: 'SYN-GI-1',
  documentDate: '2026-12-24',
  documentSubTypeCode: 'PRODUCTION',
  statusCode: 'POSTED',
  warehouse: { code: 'WH-A', name: '자재 창고' },
  toWarehouse: { code: 'WH-B', name: '생산 창고' },
  supplier: null,
  customer: null,
  productionLines: [
    { lineCode: 'L1', lineName: '조립 1라인', nameVi: null },
    { lineCode: 'L2', lineName: '조립 2라인', nameVi: null },
  ],
  lineNo: 1,
  itemCode: 'SYN-ITEM',
  itemName: '예시 품목',
  spec: null,
  lotNo: 'SYN-LOT-1',
  location: { code: 'A-01', name: 'A-01', alias: 'A열' },
  plannedQty: 1200,
  processedQty: 0.5,
  unitCode: 'KG',
  ...overrides,
});

const shipment = line({
  documentSubTypeCode: 'SHIPMENT',
  toWarehouse: null,
  productionLines: [],
  customer: { code: 'C1', name: '예시 고객사' },
});

const sheetOf = async (type: LineDocumentType, lines: DocumentProgressLine[]) => {
  const names = { statusName: (code: string) => code, subTypeName: (code: string) => code };
  const sheet = fillLineExport(await newWorkbook(), type, lines, names).worksheets[1];
  if (sheet === undefined) throw new Error('시트가 없습니다.');
  const textsOf = (row: number): string[] =>
    Array.from({ length: sheet.columnCount }, (_, index) =>
      cellValueText(sheet.getRow(row).getCell(index + 1).value),
    );
  const headers = textsOf(1);

  return {
    sheet,
    headers,
    valueOf: (row: number, header: string) => textsOf(row)[headers.indexOf(header)],
  };
};

describe('fillLineExport', () => {
  it('출하가 없으면 생산 라인과 받는 창고를 적고 고객사는 뺀다', async () => {
    const { headers, valueOf } = await sheetOf('GOODS_ISSUE', [line()]);

    expect(headers).not.toContain(h.customer);
    expect(headers).not.toContain(h.supplier);
    expect(valueOf(2, h.productionLine)).toBe('조립 1라인 외 1');
    expect(valueOf(2, h.toWarehouse)).toBe('WH-B 생산 창고');
    expect(valueOf(2, h.location)).toBe('A열 (A-01)');
  });

  it('출하만 있으면 고객사를 적고 생산 라인과 받는 창고는 뺀다', async () => {
    const { headers, valueOf } = await sheetOf('GOODS_ISSUE', [shipment]);

    expect(headers).not.toContain(h.productionLine);
    expect(headers).not.toContain(h.toWarehouse);
    expect(valueOf(2, h.customer)).toBe('예시 고객사');
  });

  it('섞여 있으면 세 열을 두고 해당 없는 칸은 비운다', async () => {
    const { valueOf } = await sheetOf('GOODS_ISSUE', [line(), shipment]);

    expect(valueOf(2, h.customer)).toBe('');
    expect(valueOf(3, h.customer)).toBe('예시 고객사');
    expect(valueOf(3, h.productionLine)).toBe('');
    expect(valueOf(3, h.toWarehouse)).toBe('');
  });

  it('입고는 거래처와 입고 창고를 적는다', async () => {
    const { headers, valueOf } = await sheetOf('GOODS_RECEIPT', [
      line({ supplier: { code: 'S1', name: '예시 공급사' } }),
    ]);

    expect(valueOf(2, h.supplier)).toBe('예시 공급사');
    expect(valueOf(2, h.receiptWarehouse)).toBe('WH-A 자재 창고');
    expect(headers).not.toContain(h.productionLine);
  });

  it('수량은 숫자로 넣고 정수에는 소수점을 붙이지 않는다', async () => {
    const { sheet, headers } = await sheetOf('GOODS_ISSUE', [line()]);
    const t = messages.documentProgress.table;
    const planned = sheet.getRow(2).getCell(headers.indexOf(t.plannedQty) + 1);
    const processed = sheet.getRow(2).getCell(headers.indexOf(t.processedQty) + 1);

    expect([planned.value, planned.numFmt]).toEqual([1200, '#,##0']);
    expect([processed.value, processed.numFmt]).toEqual([0.5, '#,##0.######']);
  });
});

describe('summarizeByItem', () => {
  it('품목코드 순으로 합치고 전표와 LOT은 서로 다른 것만 센다', () => {
    const rows = summarizeByItem([
      line({ itemCode: 'SYN-B' }),
      line({ documentId: 2, lotNo: 'SYN-LOT-1', processedQty: 0.1 }),
      line({ documentId: 2, lineNo: 2, lotNo: 'SYN-LOT-2', processedQty: 0.2 }),
      line({ documentId: 3, lotNo: 'SYN-LOT-2', processedQty: 0 }),
    ]);

    expect(rows.map((row) => row.itemCode)).toEqual(['SYN-B', 'SYN-ITEM']);
    expect(rows[1]).toMatchObject({ processedQty: 0.3, documentCount: 2, lotCount: 2 });
  });

  it('상태, 세부 구분, 단위가 다르면 수량을 섞지 않는다', () => {
    const rows = summarizeByItem([
      line(),
      line({ statusCode: 'CANCELLED' }),
      line({ documentSubTypeCode: 'SUPPLIER_RETURN' }),
      line({ unitCode: 'EA' }),
    ]);

    expect(rows).toHaveLength(4);
    expect(rows.every((row) => row.processedQty === 0.5)).toBe(true);
  });
});

describe('lineExportFileName', () => {
  it('창고코드와 기간을 넣고 기간이 없으면 오늘을 넣는다', () => {
    const period = { from: '2026-12-01', to: '2026-12-24' };

    expect(lineExportFileName('GOODS_RECEIPT', 'WH-A', period, '20261228')).toBe(
      '입고전표_WH-A_2026-12-01_2026-12-24.xlsx',
    );
    expect(lineExportFileName('GOODS_ISSUE', 'WH-A', {}, '20261228')).toBe(
      '출고전표_WH-A_20261228.xlsx',
    );
  });
});
