const SEPARATOR = '|';
const SEGMENT_COUNT = 5;

const PRINTABLE = /^[\x20-\x7E]+$/;

const QTY = /^\d+(\.\d+)?$/;

const SERIAL = /^\d{4}$/;

export interface MaterialLotSegments {
  itemCode: string;
  qty: string;
  date: string;
  supplier: string;
  serial: string;
}

export type MaterialLotNoProblem = 'format' | 'badDate';

export const isYymmdd = (value: string): boolean => {
  if (!/^\d{6}$/.test(value)) {
    return false;
  }

  const year = 2000 + Number(value.slice(0, 2));
  const month = Number(value.slice(2, 4));
  const day = Number(value.slice(4, 6));
  const at = new Date(Date.UTC(year, month - 1, day));

  return at.getUTCFullYear() === year && at.getUTCMonth() === month - 1 && at.getUTCDate() === day;
};

const shapeOf = (value: string): MaterialLotSegments | null => {
  const parts = value.split(SEPARATOR);

  if (parts.length !== SEGMENT_COUNT) {
    return null;
  }

  const [itemCode = '', qty = '', date = '', supplier = '', serial = ''] = parts;

  if (
    !PRINTABLE.test(itemCode) ||
    !PRINTABLE.test(supplier) ||
    !QTY.test(qty) ||
    !/^\d{6}$/.test(date) ||
    !SERIAL.test(serial) ||
    serial === '0000'
  ) {
    return null;
  }

  return { itemCode, qty, date, supplier, serial };
};

export const materialLotNoProblemOf = (value: string): MaterialLotNoProblem | null => {
  const shape = shapeOf(value);

  if (shape === null) {
    return 'format';
  }

  return isYymmdd(shape.date) ? null : 'badDate';
};

export const parseMaterialLotNo = (value: string): MaterialLotSegments | null => {
  const shape = shapeOf(value);

  return shape !== null && isYymmdd(shape.date) ? shape : null;
};

export const isMaterialLotNo = (value: string): boolean => parseMaterialLotNo(value) !== null;

export interface MaterialLotCodes {
  itemCode: string;
}

export type MaterialLotCodeMismatch = 'otherItem';

export const codeMismatchOf = (
  segments: MaterialLotSegments,
  codes: MaterialLotCodes,
): MaterialLotCodeMismatch | null => (segments.itemCode === codes.itemCode ? null : 'otherItem');

export const itemCodeOf = (lotNo: string): string | null =>
  parseMaterialLotNo(lotNo)?.itemCode ?? null;
