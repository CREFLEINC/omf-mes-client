import { LOCALES } from '@omf-mes/i18n';

import { parseQtyInput } from '../../patterns/package-qty';
import { divides, REMARKS_MAX } from './form';

export const BATCH_FIELDS = [
  'itemCode',
  'lotTypeCode',
  'warehouseCode',
  'locationCode',
  'quantity',
  'manufacturedOn',
  'packageUomCode',
  'packageCount',
  'remarks',
] as const;

export type BatchField = (typeof BATCH_FIELDS)[number];
export type BatchValues = Record<BatchField, string>;

export interface BatchRow extends BatchValues {
  key: string;
}

export const MAX_BATCH_LINES = 5000;

export type IssueCode =
  'REQUIRED' | 'NUMBER' | 'DATE' | 'PAIR' | 'INDIVISIBLE' | 'TOO_LONG' | 'LOT_TYPE';

export type BatchLotType = 'MATERIAL' | 'PRODUCTION';

const BATCH_LOT_TYPES: readonly BatchLotType[] = ['MATERIAL', 'PRODUCTION'];

const lotTypeKey = (text: string): string =>
  text.replace(/\s+/g, '').replace(/lot$/i, '').toLowerCase();

const LOT_TYPE_WORDS = new Map<string, BatchLotType>(
  BATCH_LOT_TYPES.flatMap((code) => [
    [lotTypeKey(code), code] as const,
    ...Object.values(LOCALES).flatMap((locale) => [
      [lotTypeKey(locale.stockDirectRegistration.batch.lotTypeValues[code]), code] as const,
      [lotTypeKey(locale.stockDirectRegistration.lotTypes[code]), code] as const,
    ]),
  ]),
);

export const parseLotType = (text: string): BatchLotType | null | undefined => {
  if (text.trim() === '') return null;
  return LOT_TYPE_WORDS.get(lotTypeKey(text));
};

export interface FieldIssue {
  field: BatchField;
  code: IssueCode;
}

let rowSeq = 0;

export const newRow = (values: Partial<BatchValues> = {}): BatchRow => {
  rowSeq += 1;
  return {
    key: `row-${Date.now().toString(36)}-${rowSeq.toString(36)}`,
    itemCode: '',
    lotTypeCode: '',
    warehouseCode: '',
    locationCode: '',
    quantity: '',
    manufacturedOn: '',
    packageUomCode: '',
    packageCount: '',
    remarks: '',
    ...values,
  };
};

const MATERIAL_LOT_ITEM_TYPES: readonly string[] = [
  'RAW_MATERIAL',
  'SUBSIDIARY_MATERIAL',
  'MERCHANDISE',
];

export interface DefaultPackage {
  itemTypeCode: string;
  packageUomCode: string | null;
  packageCount: number | null;
  lotSize: number | null;
}

const MICRO = 1_000_000;

const toMicro = (value: number): number => Math.round(value * MICRO);

const quantityText = (micro: number): string => String(micro / MICRO);

const packageCountFor = (quantityMicro: number, perPackageMicro: number): number | null => {
  const count = Math.ceil(quantityMicro / perPackageMicro);
  return count >= 1 && divides(quantityMicro / MICRO, count) ? count : null;
};

const valuesOf = (row: BatchValues): BatchValues =>
  Object.fromEntries(BATCH_FIELDS.map((field) => [field, row[field]])) as BatchValues;

const packed = (row: BatchRow, uomCode: string, count: number | null): BatchRow =>
  count === null ? row : { ...row, packageUomCode: uomCode, packageCount: String(count) };

export const splitByDefaultLot = (row: BatchRow, pack: DefaultPackage): BatchRow[] => {
  if (row.packageUomCode.trim() !== '' || row.packageCount.trim() !== '') return [row];
  const { packageUomCode, packageCount, lotSize } = pack;
  if (packageUomCode === null || packageCount === null || packageCount < 1) return [row];
  const lotType = parseLotType(row.lotTypeCode);
  const materialLot =
    lotType === 'MATERIAL' ||
    (lotType === null && MATERIAL_LOT_ITEM_TYPES.includes(pack.itemTypeCode));
  if (!materialLot) return [row];
  const quantity = parseQtyInput(row.quantity);
  if (quantity === null || !(quantity > 0)) return [row];
  const quantityMicro = toMicro(quantity);
  if (lotSize === null || !(lotSize > 0)) {
    const fits = quantity >= packageCount && divides(quantity, packageCount);
    return [packed(row, packageUomCode, fits ? packageCount : null)];
  }
  const lotMicro = toMicro(lotSize);
  const perPackageMicro = lotMicro / packageCount;
  const fullLots = Math.floor(quantityMicro / lotMicro);
  const restMicro = quantityMicro - fullLots * lotMicro;
  const fullCount = divides(lotSize, packageCount) ? packageCount : null;
  const quantities = [
    ...Array.from({ length: fullLots }, () => lotMicro),
    ...(restMicro > 0 ? [restMicro] : []),
  ];
  return quantities.map((micro, index) => {
    const base: BatchRow =
      index === 0
        ? { ...row, quantity: quantityText(micro) }
        : newRow({ ...valuesOf(row), quantity: quantityText(micro) });
    return packed(
      base,
      packageUomCode,
      micro === lotMicro ? fullCount : packageCountFor(micro, perPackageMicro),
    );
  });
};

export const isBlankRow = (row: BatchValues): boolean =>
  BATCH_FIELDS.every((field) => row[field].trim() === '');

export const withTrailingBlank = (rows: readonly BatchRow[]): BatchRow[] => {
  const filled = [...rows];
  while (filled.length > 0 && isBlankRow(filled[filled.length - 1] as BatchRow)) filled.pop();
  return filled.length < MAX_BATCH_LINES ? [...filled, newRow()] : filled;
};

export const filledRows = (rows: readonly BatchRow[]): BatchRow[] =>
  rows.filter((row) => !isBlankRow(row));

export const splitClipboard = (text: string): string[][] => {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
  return lines.map((line) => line.split('\t'));
};

export const isGridPaste = (text: string): boolean => /[\t\n\r]/.test(text.trimEnd());

export const pasteInto = (
  rows: readonly BatchRow[],
  at: { row: number; field: number },
  cells: readonly (readonly string[])[],
): { rows: BatchRow[]; dropped: number } => {
  const next = [...rows];
  let dropped = 0;
  cells.forEach((values, offset) => {
    const index = at.row + offset;
    if (index >= MAX_BATCH_LINES) {
      dropped += 1;
      return;
    }
    const patch: Partial<BatchValues> = {};
    values.forEach((value, column) => {
      const field = BATCH_FIELDS[at.field + column];
      if (field !== undefined) patch[field] = value.trim();
    });
    const base = next[index];
    next[index] = base === undefined ? newRow(patch) : { ...base, ...patch };
  });
  return { rows: next, dropped };
};

export const appendRows = (
  rows: readonly BatchRow[],
  values: readonly BatchValues[],
): { rows: BatchRow[]; dropped: number } => {
  const kept = filledRows(rows);
  const room = Math.max(0, MAX_BATCH_LINES - kept.length);
  const added = values.slice(0, room).map((value) => newRow(value));
  return { rows: [...kept, ...added], dropped: values.length - added.length };
};

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

const isDate = (value: string): boolean => {
  const match = DATE.exec(value);
  if (match === null) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
};

export const checkRow = (row: BatchValues): FieldIssue[] => {
  const issues: FieldIssue[] = [];
  const value = (field: BatchField): string => row[field].trim();
  for (const field of ['itemCode', 'warehouseCode', 'locationCode', 'quantity'] as const) {
    if (value(field) === '') issues.push({ field, code: 'REQUIRED' });
  }
  const quantity = parseQtyInput(value('quantity'));
  if (value('quantity') !== '' && (quantity === null || !(quantity > 0))) {
    issues.push({ field: 'quantity', code: 'NUMBER' });
  }
  if (value('manufacturedOn') !== '' && !isDate(value('manufacturedOn'))) {
    issues.push({ field: 'manufacturedOn', code: 'DATE' });
  }
  const hasUom = value('packageUomCode') !== '';
  const hasCount = value('packageCount') !== '';
  if (hasUom !== hasCount) {
    issues.push({ field: hasUom ? 'packageCount' : 'packageUomCode', code: 'PAIR' });
  } else if (hasCount) {
    const count = parseQtyInput(value('packageCount'));
    if (count === null || !Number.isInteger(count) || count < 1) {
      issues.push({ field: 'packageCount', code: 'NUMBER' });
    } else if (quantity !== null && quantity > 0 && !divides(quantity, count)) {
      issues.push({ field: 'packageCount', code: 'INDIVISIBLE' });
    }
  }
  if (value('remarks').length > REMARKS_MAX) issues.push({ field: 'remarks', code: 'TOO_LONG' });
  if (parseLotType(row.lotTypeCode) === undefined) {
    issues.push({ field: 'lotTypeCode', code: 'LOT_TYPE' });
  }
  return issues;
};

export interface BatchLine {
  itemCode?: string;
  lotTypeCode?: BatchLotType;
  warehouseCode?: string;
  locationCode?: string;
  quantity?: number;
  manufacturedOn?: string;
  packageUomCode?: string;
  packageCount?: number;
  remarks?: string;
}

export const toBatchLine = (row: BatchValues): BatchLine => {
  const text = (field: BatchField): string | undefined => {
    const value = row[field].trim();
    return value === '' ? undefined : value;
  };
  const quantity = parseQtyInput(row.quantity);
  const manufacturedOn = text('manufacturedOn');
  const packageCount = parseQtyInput(row.packageCount);
  const remarks = text('remarks');
  const line: BatchLine = {
    itemCode: text('itemCode'),
    lotTypeCode: parseLotType(row.lotTypeCode) ?? undefined,
    warehouseCode: text('warehouseCode'),
    locationCode: text('locationCode'),
    quantity: quantity ?? undefined,
    manufacturedOn:
      manufacturedOn !== undefined && isDate(manufacturedOn) ? manufacturedOn : undefined,
    packageUomCode: text('packageUomCode'),
    packageCount:
      packageCount !== null && Number.isInteger(packageCount) && packageCount >= 1
        ? packageCount
        : undefined,
    remarks: remarks !== undefined && remarks.length <= REMARKS_MAX ? remarks : undefined,
  };
  return Object.fromEntries(
    Object.entries(line).filter(([, value]) => value !== undefined),
  ) as BatchLine;
};
