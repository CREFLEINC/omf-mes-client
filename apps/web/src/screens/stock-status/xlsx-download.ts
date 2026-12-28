import type { Workbook } from 'exceljs';

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export const dateStamp = (today: Date): string => {
  const pad = (value: number): string => String(value).padStart(2, '0');

  return `${String(today.getFullYear())}${pad(today.getMonth() + 1)}${pad(today.getDate())}`;
};

export const saveWorkbook = async (workbook: Workbook, fileName: string): Promise<void> => {
  const blob = new Blob([await workbook.xlsx.writeBuffer()], { type: XLSX_TYPE });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
};

export interface ExportColumn<T> {
  header: string;
  width: number;
  value: (row: T) => string | number | null;
}

export const fillExportSheet = <T>(
  workbook: Workbook,
  sheetName: string,
  columns: readonly ExportColumn<T>[],
  rows: readonly T[],
): Workbook => {
  const sheet = workbook.addWorksheet(sheetName, { views: [{ state: 'frozen', ySplit: 1 }] });
  sheet.addRow(columns.map((column) => column.header));
  sheet.getRow(1).font = { bold: true };
  for (const row of rows) sheet.addRow(columns.map((column) => column.value(row)));
  columns.forEach((column, index) => {
    sheet.getColumn(index + 1).width = column.width;
  });
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };
  return workbook;
};
