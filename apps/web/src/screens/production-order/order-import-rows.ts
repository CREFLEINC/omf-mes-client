import type { ProductionOrderImportLineInput } from '@omf-mes/api-client';

export const IMPORT_FIELDS = [
  'productionOrderNo',
  'itemCode',
  'orderQty',
  'uomCode',
  'plannedStartDate',
  'dueDate',
  'operationNo',
  'orderStatus',
  'producedQty',
] as const;

export type ImportField = (typeof IMPORT_FIELDS)[number];

export const NUMBER_FIELDS: readonly ImportField[] = ['orderQty', 'producedQty'];
export const DATE_FIELDS: readonly ImportField[] = ['plannedStartDate', 'dueDate'];

export const MAX_IMPORT_LINES = 300;

export interface ImportRow {
  rowNo: number;
  itemName: string;
  values: Record<ImportField, string>;
  unreadable: ImportField[];
}

export interface ImportSheet {
  sheetName: string;
  rows: ImportRow[];
}

const textOrNull = (text: string): string | null => (text === '' ? null : text);

const numberOrNull = (text: string): number | null => (text === '' ? null : Number(text));

export const toImportLine = (
  row: ImportRow,
  storageLocationCode: string,
): ProductionOrderImportLineInput => ({
  productionOrderNo: textOrNull(row.values.productionOrderNo),
  itemCode: textOrNull(row.values.itemCode),
  orderQty: numberOrNull(row.values.orderQty),
  uomCode: textOrNull(row.values.uomCode),
  plannedStartDate: textOrNull(row.values.plannedStartDate),
  dueDate: textOrNull(row.values.dueDate),
  operationNo: textOrNull(row.values.operationNo),
  storageLocationCode: textOrNull(storageLocationCode),
  orderStatus: textOrNull(row.values.orderStatus),
  producedQty: numberOrNull(row.values.producedQty),
});

export const matchesImportSearch = (row: ImportRow, term: string): boolean => {
  const needle = term.trim().toLowerCase();
  if (needle === '') return true;
  return [row.values.productionOrderNo, row.values.itemCode, row.itemName].some((text) =>
    text.toLowerCase().includes(needle),
  );
};
