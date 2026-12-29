import type { PendingLot } from './direct';

export type EntryMode = 'BOX' | 'QTY';

export type Remaining = Pick<PendingLot, 'qty' | 'boxCount' | 'qtyPerBox'>;

export interface PutawayRest {
  qty: number;
  boxes: number | null;
}

export type EntryFault = 'invalid' | 'tooMany';

export interface PutawayEntry {
  valid: boolean;
  fault: EntryFault | null;
  qty: number;
  boxCount: number | null;
  rest: PutawayRest | null;
}

const round = (value: number): number => Math.round(value * 1_000_000) / 1_000_000;

const perBoxOf = (lot: Remaining): number | null =>
  typeof lot.qtyPerBox === 'number' && lot.qtyPerBox > 0 ? lot.qtyPerBox : null;

export const countsBoxes = (lot: Remaining): boolean => perBoxOf(lot) !== null;

export const boxesOf = (qty: number, lot: Remaining): number | null => {
  const perBox = perBoxOf(lot);

  return perBox === null ? null : Math.ceil(round(qty / perBox));
};

export const remainingBoxesOf = (lot: Remaining): number | null =>
  countsBoxes(lot) ? (lot.boxCount ?? boxesOf(lot.qty, lot)) : null;

export const dividesQty = (lot: Pick<PendingLot, 'lotUnitCode'>): boolean =>
  (lot.lotUnitCode ?? 'LOT') === 'LOT';

export const partlyPutAway = (lot: Pick<PendingLot, 'qty' | 'lotQty' | 'putAways'>): boolean =>
  (lot.putAways?.length ?? 0) > 0 || (lot.lotQty !== undefined && lot.qty < lot.lotQty);

export const initialModeOf = (lot: Remaining): EntryMode => (countsBoxes(lot) ? 'BOX' : 'QTY');

export const initialTextOf = (lot: Remaining, mode: EntryMode): string =>
  String(mode === 'BOX' ? (remainingBoxesOf(lot) ?? '') : lot.qty);

const faulty = (fault: EntryFault): PutawayEntry => ({
  valid: false,
  fault,
  qty: 0,
  boxCount: null,
  rest: null,
});

const entryFor = (lot: Remaining, qty: number): PutawayEntry => {
  const left = round(lot.qty - qty);

  return {
    valid: true,
    fault: null,
    qty,
    boxCount: boxesOf(qty, lot),
    rest: left <= 0 ? null : { qty: left, boxes: boxesOf(left, lot) },
  };
};

export const entryOf = (lot: Remaining, mode: EntryMode, text: string): PutawayEntry => {
  const trimmed = text.trim();
  const perBox = perBoxOf(lot);

  if (mode === 'BOX') {
    const boxes = remainingBoxesOf(lot);
    if (perBox === null || boxes === null || !/^\d+$/.test(trimmed)) return faulty('invalid');
    const count = Number(trimmed);
    if (count < 1) return faulty('invalid');
    if (count > boxes) return faulty('tooMany');

    return entryFor(lot, count === boxes ? lot.qty : round(count * perBox));
  }

  if (!/^\d+(\.\d+)?$/.test(trimmed)) return faulty('invalid');
  const qty = round(Number(trimmed));
  if (qty <= 0) return faulty('invalid');
  if (qty > lot.qty) return faulty('tooMany');

  return entryFor(lot, qty);
};

export const switchedTextOf = (lot: Remaining, from: EntryMode, text: string): string => {
  const entry = entryOf(lot, from, text);
  const to: EntryMode = from === 'BOX' ? 'QTY' : 'BOX';

  if (!entry.valid) return initialTextOf(lot, to);

  return String(to === 'QTY' ? entry.qty : (entry.boxCount ?? ''));
};

export const lotAfter = (lot: PendingLot, remainingQty: number): PendingLot => ({
  ...lot,
  qty: remainingQty,
  ...(countsBoxes(lot) ? { boxCount: boxesOf(remainingQty, lot) } : {}),
});
