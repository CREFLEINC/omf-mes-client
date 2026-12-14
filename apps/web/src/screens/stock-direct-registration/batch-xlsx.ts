import { LOCALES, messages } from '@omf-mes/i18n';
import type { Cell, Workbook } from 'exceljs';

import { BATCH_FIELDS, isBlankRow, type BatchField, type BatchValues } from './batch-rows';

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const normalize = (text: string): string => text.replace(/\s+/g, '').toLowerCase();

const HEADER_FIELDS = new Map<string, BatchField>(
  BATCH_FIELDS.flatMap((field) => [
    [normalize(field), field] as const,
    ...Object.values(LOCALES).map(
      (locale) =>
        [normalize(locale.stockDirectRegistration.batch.templateHeaders[field]), field] as const,
    ),
  ]),
);

const pad = (value: number): string => String(value).padStart(2, '0');

const dateText = (date: Date): string =>
  `${String(date.getUTCFullYear())}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;

const valueText = (value: unknown): string => {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return dateText(value);
  if (typeof value === 'number') return String(value);
  if (typeof value === 'string') return value.trim();
  if (typeof value !== 'object') return '';
  if ('richText' in value && Array.isArray(value.richText)) {
    return value.richText
      .map((part: unknown) =>
        typeof part === 'object' && part !== null && 'text' in part ? String(part.text) : '',
      )
      .join('')
      .trim();
  }
  if ('result' in value) return valueText(value.result);
  if ('text' in value) return valueText(value.text);
  return '';
};

const EXCEL_EPOCH = Date.UTC(1899, 11, 30);
const DAY_MS = 86_400_000;

const cellText = (cell: Cell, field: BatchField): string => {
  const { value } = cell;
  if (field === 'manufacturedOn' && typeof value === 'number' && value > 0 && value < 2_958_466) {
    return dateText(new Date(EXCEL_EPOCH + Math.round(value) * DAY_MS));
  }
  return valueText(value);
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
    const field = HEADER_FIELDS.get(normalize(valueText(cell.value)));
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

const newWorkbook = async (): Promise<Workbook> => {
  const { default: ExcelJS } = await import('exceljs');
  return new ExcelJS.Workbook();
};

export const readBatchFile = async (file: Blob): Promise<BatchValues[] | null> => {
  const workbook = await newWorkbook();
  try {
    await workbook.xlsx.load(await file.arrayBuffer());
  } catch {
    return null;
  }
  return readBatchRows(workbook);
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
