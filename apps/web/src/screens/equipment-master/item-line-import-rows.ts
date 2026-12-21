import type { ItemProductionLineImportLineInput } from '@omf-mes/api-client';

export const IMPORT_FIELDS = [
  'lineCode',
  'itemCode',
  'isDefault',
  'priorityNo',
  'isActive',
  'remarks',
] as const;

export type ImportField = (typeof IMPORT_FIELDS)[number];

export const MAX_IMPORT_LINES = 1000;

export interface ImportRow {
  rowNo: number;
  values: Record<ImportField, string>;
  unreadable: ImportField[];
}

const TRUE_TEXTS = new Set(['y', 'yes', 'true', '1', 'o', '예', '사용', '기본']);
const FALSE_TEXTS = new Set(['n', 'no', 'false', '0', 'x', '아니요', '미사용']);

export const flagOf = (text: string): boolean | null | undefined => {
  const normalized = text.trim().toLowerCase();
  if (normalized === '') return null;
  if (TRUE_TEXTS.has(normalized)) return true;
  if (FALSE_TEXTS.has(normalized)) return false;
  return undefined;
};

const PRIORITY_TEXT = /^\d+$/;

export const priorityOf = (text: string): number | null | undefined => {
  const trimmed = text.trim().replace(/\.0+$/, '');
  if (trimmed === '') return null;
  return PRIORITY_TEXT.test(trimmed) ? Number(trimmed) : undefined;
};

export const unreadableOf = (values: Record<ImportField, string>): ImportField[] => [
  ...(flagOf(values.isDefault) === undefined ? (['isDefault'] as const) : []),
  ...(priorityOf(values.priorityNo) === undefined ? (['priorityNo'] as const) : []),
  ...(flagOf(values.isActive) === undefined ? (['isActive'] as const) : []),
];

const textOrNull = (text: string): string | null => {
  const trimmed = text.trim();
  return trimmed === '' ? null : trimmed;
};

export const toImportLine = (row: ImportRow): ItemProductionLineImportLineInput => ({
  lineCode: textOrNull(row.values.lineCode),
  itemCode: textOrNull(row.values.itemCode),
  isDefault: flagOf(row.values.isDefault) ?? null,
  priorityNo: priorityOf(row.values.priorityNo) ?? null,
  isActive: flagOf(row.values.isActive) ?? null,
  remarks: textOrNull(row.values.remarks),
});

export const isBlankRow = (values: Record<ImportField, string>): boolean =>
  IMPORT_FIELDS.every((field) => values[field].trim() === '');
