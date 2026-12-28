import { messages } from '@omf-mes/i18n';
import { LOCALES } from '@omf-mes/i18n/locales';
import type { Workbook } from 'exceljs';

import { cellValueText, loadWorkbook, newWorkbook } from '../../patterns/xlsx-cell';
import {
  IMPORT_FIELDS,
  isBlankRow,
  unreadableOf,
  type ImportField,
  type ImportRow,
} from './item-line-import-rows';

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const REQUIRED_FIELDS: readonly ImportField[] = ['lineCode', 'itemCode'];

export const requiredTitleText = (): string =>
  REQUIRED_FIELDS.map(
    (field) => messages.equipmentMaster.itemLines.import.templateHeaders[field],
  ).join(', ');

const normalize = (text: string): string => text.replace(/\s+/g, '').toLowerCase();

const HEADER_FIELDS = new Map<string, ImportField>(
  IMPORT_FIELDS.flatMap((field) => [
    [normalize(field), field] as const,
    ...Object.values(LOCALES).map(
      (locale) =>
        [normalize(locale.equipmentMaster.itemLines.import.templateHeaders[field]), field] as const,
    ),
  ]),
);

export const fillTemplate = (workbook: Workbook): Workbook => {
  const t = messages.equipmentMaster.itemLines.import;
  const sheet = workbook.addWorksheet(t.templateSheet, {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  sheet.columns = IMPORT_FIELDS.map((field) => ({
    header: t.templateHeaders[field],
    key: field,
    width: field === 'remarks' ? 30 : 16,
    style: field.endsWith('Code') ? { numFmt: '@' } : {},
  }));
  sheet.getRow(1).font = { bold: true };
  return workbook;
};

export const readImportRows = (workbook: Workbook): ImportRow[] | null => {
  for (const sheet of workbook.worksheets) {
    const columns = new Map<number, ImportField>();
    sheet.getRow(1).eachCell((cell, column) => {
      const field = HEADER_FIELDS.get(normalize(cellValueText(cell.value)));
      if (field !== undefined && ![...columns.values()].includes(field)) {
        columns.set(column, field);
      }
    });
    const found = [...columns.values()];
    if (!REQUIRED_FIELDS.every((field) => found.includes(field))) continue;

    const rows: ImportRow[] = [];
    for (let rowNo = 2; rowNo <= sheet.rowCount; rowNo += 1) {
      const row = sheet.getRow(rowNo);
      const values = Object.fromEntries(IMPORT_FIELDS.map((field) => [field, ''])) as Record<
        ImportField,
        string
      >;
      for (const [column, field] of columns) {
        values[field] = cellValueText(row.getCell(column).value);
      }
      if (isBlankRow(values)) continue;
      rows.push({ rowNo, values, unreadable: unreadableOf(values) });
    }
    return rows;
  }
  return null;
};

export const readImportFile = async (file: Blob): Promise<ImportRow[] | null> => {
  const workbook = await loadWorkbook(file);
  return workbook === null ? null : readImportRows(workbook);
};

export const downloadTemplate = async (): Promise<void> => {
  const workbook = fillTemplate(await newWorkbook());
  const blob = new Blob([await workbook.xlsx.writeBuffer()], { type: XLSX_TYPE });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = messages.equipmentMaster.itemLines.import.templateFile;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
};
