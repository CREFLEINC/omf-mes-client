import type { Row, Workbook, Worksheet } from 'exceljs';

import {
  cellRawValue,
  cellValueText,
  isoDateOf,
  isoDateOfSerialDay,
  loadWorkbook,
} from '../../patterns/xlsx-cell';
import {
  DATE_FIELDS,
  IMPORT_FIELDS,
  NUMBER_FIELDS,
  type ImportField,
  type ImportRow,
  type ImportSheet,
} from './order-import-rows';

type ReadField = ImportField | 'itemName';

const TITLES: Record<ReadField, string> = {
  productionOrderNo: '제조오더번호',
  itemCode: '품목',
  itemName: '품목명',
  orderQty: '오더수량',
  uomCode: '오더단위',
  plannedStartDate: '착수예정일',
  dueDate: '완료예정일',
  operationNo: '공정',
  orderStatus: '오더상태',
  producedQty: '생산수량',
};

const REQUIRED_TITLES: readonly ReadField[] = ['productionOrderNo', 'itemCode', 'orderQty'];

export const REQUIRED_TITLE_TEXT = REQUIRED_TITLES.map((field) => TITLES[field]).join(', ');

const TITLE_SEARCH_ROWS = 50;

const normalize = (text: string): string => text.replace(/\s+/g, '').toLowerCase();

const FIELD_OF_TITLE = new Map<string, ReadField>(
  (Object.keys(TITLES) as ReadField[]).flatMap((field) => [
    [normalize(TITLES[field]), field] as const,
    [normalize(field), field] as const,
  ]),
);

type TitleColumns = Map<ReadField, number[]>;

const titleColumnsOf = (row: Row): TitleColumns => {
  const columns: TitleColumns = new Map();
  row.eachCell((cell, column) => {
    const field = FIELD_OF_TITLE.get(normalize(cellValueText(cell.value)));
    if (field === undefined) return;
    columns.set(field, [...(columns.get(field) ?? []), column]);
  });
  return columns;
};

const findTitleRow = (sheet: Worksheet): { rowNo: number; columns: TitleColumns } | null => {
  const last = Math.min(sheet.rowCount, TITLE_SEARCH_ROWS);
  for (let rowNo = 1; rowNo <= last; rowNo += 1) {
    const columns = titleColumnsOf(sheet.getRow(rowNo));
    if (REQUIRED_TITLES.every((field) => columns.has(field))) return { rowNo, columns };
  }
  return null;
};

const firstFilled = (row: Row, columns: readonly number[] | undefined): unknown => {
  for (const column of columns ?? []) {
    const value = cellRawValue(row.getCell(column).value);
    if (cellValueText(value) !== '') return value;
  }
  return null;
};

const DATE_TEXT = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s].*)?$/;

const isRealDate = (year: number, month: number, day: number): boolean => {
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
};

const dateOf = (value: unknown): string | null => {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : isoDateOf(value);
  if (typeof value === 'number') return isoDateOfSerialDay(Math.floor(value));
  const match = DATE_TEXT.exec(cellValueText(value));
  if (match === null) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  return isRealDate(year, month, day) ? isoDateOf(new Date(Date.UTC(year, month - 1, day))) : null;
};

const NUMBER_TEXT = /^-?\d+(?:\.\d+)?$/;

const numberOf = (value: unknown): string | null => {
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : null;
  const text = cellValueText(value).replace(/[,\s]/g, '');
  return NUMBER_TEXT.test(text) ? String(Number(text)) : null;
};

const readRow = (row: Row, columns: TitleColumns): ImportRow | null => {
  const values = Object.fromEntries(IMPORT_FIELDS.map((field) => [field, ''])) as Record<
    ImportField,
    string
  >;
  const unreadable: ImportField[] = [];
  for (const field of IMPORT_FIELDS) {
    const value = firstFilled(row, columns.get(field));
    const text = cellValueText(value);
    if (text === '') continue;
    const read = NUMBER_FIELDS.includes(field)
      ? numberOf(value)
      : DATE_FIELDS.includes(field)
        ? dateOf(value)
        : text;
    if (read === null) unreadable.push(field);
    values[field] = read ?? text;
  }
  if (values.productionOrderNo === '' && values.itemCode === '') return null;
  return {
    rowNo: row.number,
    itemName: cellValueText(firstFilled(row, columns.get('itemName'))),
    values,
    unreadable,
  };
};

export const readImportSheet = (workbook: Workbook): ImportSheet | null => {
  for (const sheet of workbook.worksheets) {
    const title = findTitleRow(sheet);
    if (title === null) continue;
    const rows: ImportRow[] = [];
    for (let rowNo = title.rowNo + 1; rowNo <= sheet.rowCount; rowNo += 1) {
      const row = readRow(sheet.getRow(rowNo), title.columns);
      if (row !== null) rows.push(row);
    }
    return { sheetName: sheet.name, rows };
  }
  return null;
};

export const readImportFile = async (file: Blob): Promise<ImportSheet | null> => {
  const workbook = await loadWorkbook(file);
  return workbook === null ? null : readImportSheet(workbook);
};
