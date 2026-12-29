import { messages } from '@omf-mes/i18n';
import { LOCALES } from '@omf-mes/i18n/locales';
import type { Cell, Workbook } from 'exceljs';

import {
  cellValueText,
  isoDateOfSerialDay,
  loadWorkbook,
  newWorkbook,
} from '../../patterns/xlsx-cell';
import { BATCH_FIELDS, isBlankRow, type BatchField, type BatchValues } from './batch-rows';

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const normalize = (text: string): string => text.replace(/\s+/g, '').toLowerCase();

const HEADER_FIELDS = new Map<string, BatchField>([
  ...BATCH_FIELDS.flatMap((field) => [
    [normalize(field), field] as const,
    ...Object.values(LOCALES).map(
      (locale) =>
        [normalize(locale.stockDirectRegistration.batch.templateHeaders[field]), field] as const,
    ),
  ]),
  ...Object.values(LOCALES).map(
    (locale) =>
      [
        normalize(locale.stockDirectRegistration.batch.formerLocationHeader),
        'locationCode',
      ] as const,
  ),
]);

const cellText = (cell: Cell, field: BatchField): string => {
  const { value } = cell;
  if (field === 'manufacturedOn' && typeof value === 'number') {
    const date = isoDateOfSerialDay(Math.round(value));
    if (date !== null) return date;
  }
  return cellValueText(value);
};

export const fillTemplate = (workbook: Workbook): Workbook => {
  const t = messages.stockDirectRegistration.batch;
  const sheet = workbook.addWorksheet(t.templateSheet, {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  sheet.columns = BATCH_FIELDS.map((field) => ({
    header: t.templateHeaders[field],
    key: field,
    width: field === 'remarks' ? 30 : 16,
    style: field.endsWith('Code') ? { numFmt: '@' } : {},
  }));
  sheet.getRow(1).font = { bold: true };
  return workbook;
};

export const readBatchRows = (workbook: Workbook): BatchValues[] | null => {
  const sheet = workbook.worksheets[0];
  if (sheet === undefined) return null;
  const columns = new Map<number, BatchField>();
  sheet.getRow(1).eachCell((cell, column) => {
    const field = HEADER_FIELDS.get(normalize(cellValueText(cell.value)));
    if (field !== undefined && ![...columns.values()].includes(field)) columns.set(column, field);
  });
  if (![...columns.values()].includes('itemCode')) return null;
  const rows: BatchValues[] = [];
  for (let index = 2; index <= sheet.rowCount; index += 1) {
    const row = sheet.getRow(index);
    const values = Object.fromEntries(BATCH_FIELDS.map((field) => [field, ''])) as BatchValues;
    for (const [column, field] of columns) values[field] = cellText(row.getCell(column), field);
    if (!isBlankRow(values)) rows.push(values);
  }
  return rows;
};

export const readBatchFile = async (file: Blob): Promise<BatchValues[] | null> => {
  const workbook = await loadWorkbook(file);
  return workbook === null ? null : readBatchRows(workbook);
};

export const downloadTemplate = async (): Promise<void> => {
  const workbook = fillTemplate(await newWorkbook());
  const blob = new Blob([await workbook.xlsx.writeBuffer()], { type: XLSX_TYPE });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = messages.stockDirectRegistration.batch.templateFile;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
};
