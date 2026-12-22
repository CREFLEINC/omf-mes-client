import { messages } from '@omf-mes/i18n';

import type { PuChipTone } from '../../patterns/pop-uniform';
import type { ScannedMaterial, WipLotInfo } from './scan';
import type { ReceiptLineStatus, ReceiptLineView } from './types';

const t = messages.materialInputScan;

const reference = messages.common.reference;

export const RECEIPT_STATUS_TONE: Record<ReceiptLineStatus, PuChipTone> = {
  matched: 'ok',
  short: 'warn',
  none: 'warn',
};

export const RECEIPT_STATUS_LABEL: Record<ReceiptLineStatus, string> = {
  matched: t.receiptStatus.matched,
  short: t.receiptStatus.short,
  none: t.receiptStatus.none,
};

const withUnit = (value: number, uom: string): string =>
  uom === '' ? String(value) : `${String(value)} ${uom}`;

const tidy = (value: number): number => Number(value.toFixed(6));

export const wipBasisText = (
  wip: WipLotInfo,
  remaining: number | null,
  uom: string,
): string | null =>
  wip.producedQty === null || remaining === null
    ? null
    : t.wip.basis(
        String(wip.producedQty),
        String(tidy(wip.producedQty - remaining)),
        withUnit(remaining, uom),
      );

export interface MaterialRow {
  key: string;
  lotId: number;
  lotNo: string;
  itemId: number;
  receipt?: ReceiptLineView;
  material?: ScannedMaterial;
}

export const toMaterialRows = (
  lines: readonly ReceiptLineView[],
  materials: readonly ScannedMaterial[],
  recordedLots: readonly { lotId: number; lotNo: string; itemId: number }[] = [],
): MaterialRow[] => [
  ...lines.map((line) => {
    const material = materials.find((candidate) => candidate.lotId === line.lotId);

    return {
      key: `receipt-${String(line.shopfloorReceiptLineId)}`,
      lotId: line.lotId,
      lotNo: material?.lotNo ?? line.lotNo ?? reference.unknown,
      itemId: line.itemId,
      receipt: line,
      material,
    };
  }),
  ...materials
    .filter((material) => !lines.some((line) => line.lotId === material.lotId))
    .map((material) => ({
      key: `lot-${String(material.lotId)}`,
      lotId: material.lotId,
      lotNo: material.lotNo,
      itemId: material.itemId,
      material,
    })),
  ...recordedLots
    .filter(
      (lot) =>
        !lines.some((line) => line.lotId === lot.lotId) &&
        !materials.some((material) => material.lotId === lot.lotId),
    )
    .map((lot) => ({
      key: `recorded-${String(lot.lotId)}`,
      lotId: lot.lotId,
      lotNo: lot.lotNo,
      itemId: lot.itemId,
    })),
];

export interface InputRecordView {
  key: string;
  qty: number;
  uomId: number;
  occurredAt: string;
  state: 'pending' | 'sent';
}

const pad2 = (value: number): string => String(value).padStart(2, '0');

export const timeOf = (iso: string, now: Date = new Date()): string => {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return '';
  const time = `${pad2(at.getHours())}:${pad2(at.getMinutes())}`;
  const isToday =
    at.getFullYear() === now.getFullYear() &&
    at.getMonth() === now.getMonth() &&
    at.getDate() === now.getDate();

  return isToday ? time : `${pad2(at.getMonth() + 1)}-${pad2(at.getDate())} ${time}`;
};
