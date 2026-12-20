import type { Workbook } from 'exceljs';

const pad = (value: number): string => String(value).padStart(2, '0');

export const isoDateOf = (date: Date): string =>
  `${String(date.getUTCFullYear())}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;

const EXCEL_EPOCH = Date.UTC(1899, 11, 30);
const DAY_MS = 86_400_000;
const LAST_SERIAL_DAY = 2_958_466;

export const isoDateOfSerialDay = (day: number): string | null =>
  Number.isInteger(day) && day > 0 && day < LAST_SERIAL_DAY
    ? isoDateOf(new Date(EXCEL_EPOCH + day * DAY_MS))
    : null;

export const cellValueText = (value: unknown): string => {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return isoDateOf(value);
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
  if ('result' in value) return cellValueText(value.result);
  if ('text' in value) return cellValueText(value.text);
  return '';
};

export const cellRawValue = (value: unknown): unknown =>
  typeof value === 'object' && value !== null && !(value instanceof Date) && 'result' in value
    ? value.result
    : value;

export const newWorkbook = async (): Promise<Workbook> => {
  const { default: ExcelJS } = await import('exceljs');
  return new ExcelJS.Workbook();
};

export const loadWorkbook = async (file: Blob): Promise<Workbook | null> => {
  const workbook = await newWorkbook();
  try {
    await workbook.xlsx.load(await file.arrayBuffer());
  } catch {
    return null;
  }
  return workbook;
};
