import type { MaterialLotPurchaseOrderLine, MaterialLotRevise } from '@omf-mes/api-client';

import { isLineUnitMismatch, lineUnprintedOf } from '../../patterns/material-lot-precreate';
import { parseQtyInput } from '../../patterns/package-qty';
import { isUnprinted, isWaiting, type LabelLot } from './types';

const PRECISION = 1e6;

const exact = (qty: number): number => Math.round(qty * PRECISION) / PRECISION;

export const linePrintableQtyOf = (
  line: Partial<Pick<MaterialLotPurchaseOrderLine, 'printableQty'>>,
): number | null => line.printableQty ?? null;

export const lineIssuableQtyOf = (line: MaterialLotPurchaseOrderLine): number =>
  linePrintableQtyOf(line) ??
  (line.lotDefaults === null
    ? line.remainingQty
    : Math.min(line.remainingQty, exact(line.lotDefaults.lotQty * lineUnprintedOf(line))));

export const canEnterLineQty = (line: MaterialLotPurchaseOrderLine): boolean =>
  lineUnprintedOf(line) > 0 &&
  !isLineUnitMismatch(line) &&
  (line.lotDefaults !== null || lineUnprintedOf(line) === 1);

export const hasQty = (text: string): boolean => (parseQtyInput(text) ?? 0) > 0;

export interface LineIssue {
  qty: number | null;
  sheets: number;
  isOver: boolean;
}

export const lineIssueOf = (
  line: MaterialLotPurchaseOrderLine,
  text: string | undefined,
): LineIssue => {
  const unprinted = lineUnprintedOf(line);

  if (text === undefined) return { qty: null, sheets: unprinted, isOver: false };

  const qty = parseQtyInput(text) ?? 0;

  if (qty > lineIssuableQtyOf(line)) return { qty, sheets: 0, isOver: true };
  if (line.lotDefaults === null) return { qty, sheets: 1, isOver: false };

  return {
    qty,
    sheets: Math.min(unprinted, Math.ceil(exact(qty / line.lotDefaults.lotQty))),
    isOver: false,
  };
};

export interface LotPick {
  whole: LabelLot[];
  trim: LabelLot | null;
  rest: number;
}

export const pickLotsFor = (lots: readonly LabelLot[], qty: number): LotPick => {
  const whole: LabelLot[] = [];
  const larger: LabelLot[] = [];
  let rest = qty;

  for (const lot of lots) {
    if (!isWaiting(lot) || !isUnprinted(lot)) continue;
    if (lot.lotQty <= rest) {
      whole.push(lot);
      rest = exact(rest - lot.lotQty);
    } else {
      larger.push(lot);
    }
  }

  return {
    whole,
    trim: rest > 0 ? (larger.find((lot) => lot.lastIssue === null) ?? null) : null,
    rest,
  };
};

export const trimBodyOf = (lot: Pick<LabelLot, 'package'>, qty: number): MaterialLotRevise => {
  const pack = lot.package;

  if (pack === null) return { qty, package: null };
  if (qty < pack.qtyPerPackage) {
    return { qty, package: { uomId: pack.uomId, count: 1, qtyPerPackage: qty } };
  }

  const count = exact(qty / pack.qtyPerPackage);

  return {
    qty,
    package: Number.isInteger(count)
      ? { uomId: pack.uomId, count, qtyPerPackage: pack.qtyPerPackage }
      : null,
  };
};
