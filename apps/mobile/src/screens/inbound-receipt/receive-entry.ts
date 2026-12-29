import { parseMaterialLotNo } from '../../patterns/material-lot-no';

export interface ReceiveCandidate {
  lotNo: string;
  itemCode: string | null;
  itemName: string | null;
  uomCode: string;
  labelQty: number;
  labelBoxCount: number | null;
  qtyPerBox: number | null;
}

export type EntryMode = 'BOX' | 'QTY';

export interface ReceiveFields {
  receivedQty?: number;
  boxCount?: number;
  qtyPerBox?: number;
}

export interface ReceiveGap {
  qty: number;
  boxes: number | null;
}

export interface ReceiveEntry {
  valid: boolean;
  receivedQty: number;
  boxCount: number | null;
  short: ReceiveGap | null;
  over: ReceiveGap | null;
  fields: ReceiveFields;
}

const SCALE = 1_000_000;
const round = (value: number): number => Math.round(value * SCALE) / SCALE;

const WHOLE = /^\d+$/u;
const DECIMAL = /^\d+(\.\d+)?$/u;

export const candidateOfLabel = (lotNo: string): ReceiveCandidate | null => {
  const parsed = parseMaterialLotNo(lotNo);
  const labelQty = parsed === null ? 0 : Number(parsed.qty);

  return parsed === null || !(labelQty > 0)
    ? null
    : {
        lotNo,
        itemCode: parsed.itemCode,
        itemName: null,
        uomCode: '',
        labelQty,
        labelBoxCount: null,
        qtyPerBox: null,
      };
};

export const countsBoxes = (candidate: ReceiveCandidate): boolean =>
  candidate.qtyPerBox !== null && candidate.qtyPerBox > 0;

export const labelBoxesOf = (candidate: ReceiveCandidate): number | null =>
  candidate.qtyPerBox === null || !(candidate.qtyPerBox > 0)
    ? null
    : (candidate.labelBoxCount ?? Math.ceil(round(candidate.labelQty / candidate.qtyPerBox)));

export const initialModeOf = (candidate: ReceiveCandidate): EntryMode =>
  countsBoxes(candidate) ? 'BOX' : 'QTY';

export const initialTextOf = (candidate: ReceiveCandidate, mode: EntryMode): string =>
  mode === 'BOX' ? String(labelBoxesOf(candidate) ?? '') : String(candidate.labelQty);

const gapsOf = (
  candidate: ReceiveCandidate,
  receivedQty: number,
  boxes: number | null,
): Pick<ReceiveEntry, 'short' | 'over'> => {
  const labelBoxes = labelBoxesOf(candidate);
  const qtyGap = round(candidate.labelQty - receivedQty);
  const boxGap = boxes === null || labelBoxes === null ? null : labelBoxes - boxes;

  return {
    short:
      qtyGap > 0 ? { qty: qtyGap, boxes: boxGap !== null && boxGap > 0 ? boxGap : null } : null,
    over:
      qtyGap < 0 ? { qty: -qtyGap, boxes: boxGap !== null && boxGap < 0 ? -boxGap : null } : null,
  };
};

const INVALID: ReceiveEntry = {
  valid: false,
  receivedQty: 0,
  boxCount: null,
  short: null,
  over: null,
  fields: {},
};

export const entryOf = (
  candidate: ReceiveCandidate,
  mode: EntryMode,
  text: string,
): ReceiveEntry => {
  const value = text.trim();
  const labelBoxes = labelBoxesOf(candidate);
  const qtyPerBox = candidate.qtyPerBox;

  if (mode === 'BOX') {
    if (labelBoxes === null || qtyPerBox === null || !WHOLE.test(value) || Number(value) < 1) {
      return INVALID;
    }

    const boxes = Number(value);
    const receivedQty =
      boxes === labelBoxes
        ? candidate.labelQty
        : boxes < labelBoxes
          ? round(boxes * qtyPerBox)
          : round(candidate.labelQty + (boxes - labelBoxes) * qtyPerBox);

    return {
      valid: true,
      receivedQty,
      boxCount: boxes,
      ...gapsOf(candidate, receivedQty, boxes),
      fields: boxes === labelBoxes ? {} : { receivedQty, boxCount: boxes, qtyPerBox },
    };
  }

  if (!DECIMAL.test(value) || !(Number(value) > 0)) return INVALID;

  const receivedQty = Number(value);

  return {
    valid: true,
    receivedQty,
    boxCount:
      qtyPerBox === null || !(qtyPerBox > 0) ? null : Math.ceil(round(receivedQty / qtyPerBox)),
    ...gapsOf(candidate, receivedQty, null),
    fields: receivedQty === candidate.labelQty ? {} : { receivedQty },
  };
};

export const switchedTextOf = (
  candidate: ReceiveCandidate,
  from: EntryMode,
  text: string,
): string => {
  const entry = entryOf(candidate, from, text);
  const to: EntryMode = from === 'BOX' ? 'QTY' : 'BOX';

  if (!entry.valid) return initialTextOf(candidate, to);

  return to === 'QTY' ? String(entry.receivedQty) : String(entry.boxCount ?? '');
};
