import type { LabelStateCode, PrintLabelRow } from '@omf-mes/api-client';

import { compareBundles, type GoodsIssueBundle } from '../goods-issue-qr/bundles';
import { demandLinesOf } from '../goods-issue-qr/label-parts';
import {
  isRemainingParent,
  isServerReasoned,
  needsReissueReason,
  sortForPrint,
  sourceOf,
  type SplitMaterialLot,
} from '../goods-issue-qr/split-lots';
import {
  byLocation,
  placeNameOf,
  type DirectRegistrationLot,
} from '../pop-direct-lot-label/direct-lots';

export const LABEL_KINDS = ['split', 'bundle', 'direct'] as const;
export type LabelKind = (typeof LABEL_KINDS)[number];
export type LabelOrder = 'newest' | 'oldest' | 'place';

interface LabelCommon {
  key: string;
  state: LabelStateCode;
  item: { itemCode: string; itemName: string; itemSpec?: string | null };
  qty: number;
  uomCode: string;
  isQtyChanged: boolean;
  documentNo: string;
  lines: string;
  place: string;
  at: string;
  issue: SplitMaterialLot['labelIssue'];
  needsReason: boolean;
}

export type PrintLabel = LabelCommon &
  (
    | { kind: 'split'; lot: SplitMaterialLot; splitNo: number; siblingLotIds: number[] }
    | { kind: 'bundle'; bundle: GoodsIssueBundle }
    | { kind: 'direct'; lot: DirectRegistrationLot }
  );

export const splitKey = (lotId: number): string => `split-${String(lotId)}`;

export const toPrintLabel = (row: PrintLabelRow): PrintLabel => {
  if (row.kind === 'SPLIT') {
    const lot = row.split;

    return {
      kind: 'split',
      key: splitKey(lot.lotId),
      state: row.labelState,
      lot,
      splitNo: row.splitNo,
      siblingLotIds: row.siblingLotIds,
      item: lot.item,
      qty: lot.qty,
      uomCode: lot.uomCode,
      isQtyChanged: lot.labelQtyChanged,
      documentNo: sourceOf(lot)?.no ?? '',
      lines: demandLinesOf([lot.demandWorkOrders]),
      place: lot.destination?.warehouseCode ?? '',
      at: lot.splitAt,
      issue: isServerReasoned(lot) ? null : lot.labelIssue,
      needsReason: needsReissueReason(lot),
    };
  }

  if (row.kind === 'BUNDLE') {
    const { bundle } = row;

    return {
      kind: 'bundle',
      key: `bundle-${String(bundle.labelLineId)}`,
      state: row.labelState,
      bundle,
      item: bundle.item,
      qty: bundle.qty,
      uomCode: bundle.uomCode,
      isQtyChanged: false,
      documentNo: bundle.goodsIssueNo,
      lines: demandLinesOf([bundle.demandWorkOrders]),
      place: bundle.destination?.warehouseCode ?? '',
      at: bundle.issuedAt,
      issue: bundle.labelIssue,
      needsReason: bundle.labelIssue !== null,
    };
  }

  const lot = row.direct;

  return {
    kind: 'direct',
    key: `direct-${String(lot.lotId)}`,
    state: row.labelState,
    lot,
    item: lot.item,
    qty: lot.labelQty,
    uomCode: lot.uomCode,
    isQtyChanged: lot.labelQtyChanged,
    documentNo: lot.registrationNo,
    lines: '',
    place: placeNameOf(lot) ?? '',
    at: lot.postedAt,
    issue: lot.labelIssue,
    needsReason: lot.labelIssue !== null,
  };
};

export const labelTimeOf = (label: PrintLabel, isPrinted: boolean): string =>
  isPrinted ? (label.issue?.lastIssuedAt ?? label.at) : label.at;

export const sortLabels = (
  labels: readonly PrintLabel[],
  order: LabelOrder,
  isPrinted: boolean,
): PrintLabel[] =>
  [...labels].sort((left, right) => {
    if (order === 'place') {
      if (left.kind === 'direct' && right.kind === 'direct') return byLocation(left.lot, right.lot);

      return left.place.localeCompare(right.place, 'en-US', { numeric: true });
    }
    const byTime = labelTimeOf(left, isPrinted).localeCompare(labelTimeOf(right, isPrinted));

    return order === 'oldest' ? byTime : -byTime;
  });

export const printSourcesOf = (labels: readonly PrintLabel[]) => ({
  split: sortForPrint(labels.flatMap((each) => (each.kind === 'split' ? [each.lot] : []))),
  bundle: labels
    .flatMap((each) => (each.kind === 'bundle' ? [each.bundle] : []))
    .sort(compareBundles),
  direct: labels.flatMap((each) => (each.kind === 'direct' ? [each.lot] : [])),
});

export const isRemaining = (label: PrintLabel): boolean =>
  label.kind === 'split' && isRemainingParent(label.lot);
