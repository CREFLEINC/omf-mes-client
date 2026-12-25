import { bundleQrContent, compareBundles, matchesBundle } from '../goods-issue-qr/bundles';
import type { GoodsIssueBundle } from '../goods-issue-qr/bundles';
import { demandLinesOf } from '../goods-issue-qr/label-parts';
import {
  comparePrintOrder,
  groupSplitLots,
  isRemainingParent,
  isServerReasoned,
  matchesSplitLot,
  siblingIds,
  sortForPrint,
  sourceOf,
  type SplitMaterialLot,
} from '../goods-issue-qr/split-lots';
import {
  byLocation,
  matchesDirectLot,
  placeViewOf,
  type DirectRegistrationLot,
} from '../pop-direct-lot-label/direct-lots';

export const LABEL_KINDS = ['split', 'bundle', 'direct'] as const;
export type LabelKind = (typeof LABEL_KINDS)[number];
export type LabelOrder = 'newest' | 'oldest' | 'place';

interface LabelCommon {
  key: string;
  item: { itemCode: string; itemName: string };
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
    | { kind: 'split'; lot: SplitMaterialLot; splitNo: number }
    | { kind: 'bundle'; bundle: GoodsIssueBundle }
    | { kind: 'direct'; lot: DirectRegistrationLot }
  );

export interface LabelSources {
  split: readonly SplitMaterialLot[];
  bundle: readonly GoodsIssueBundle[];
  direct: readonly DirectRegistrationLot[];
}

const splitKey = (lotId: number): string => `split-${String(lotId)}`;

export const toPrintLabels = ({ split, bundle, direct }: LabelSources): PrintLabel[] => {
  const splitIds = new Set(split.map((lot) => lot.lotId));

  return [
    ...groupSplitLots([...split].sort(comparePrintOrder)).flatMap(({ lots }) =>
      lots.map((lot, index): PrintLabel => ({
        kind: 'split',
        key: splitKey(lot.lotId),
        lot,
        splitNo: index + 1,
        item: lot.item,
        qty: lot.qty,
        uomCode: lot.uomCode,
        isQtyChanged: lot.labelQtyChanged,
        documentNo: sourceOf(lot)?.no ?? '',
        lines: demandLinesOf([lot.demandWorkOrders]),
        place: lot.destination?.warehouseCode ?? '',
        at: lot.splitAt,
        issue: isServerReasoned(lot) ? null : lot.labelIssue,
        needsReason: lot.labelIssue !== null && !isServerReasoned(lot),
      })),
    ),
    ...[...bundle].sort(compareBundles).map((each): PrintLabel => ({
      kind: 'bundle',
      key: `bundle-${String(each.labelLineId)}`,
      bundle: each,
      item: each.item,
      qty: each.qty,
      uomCode: each.uomCode,
      isQtyChanged: false,
      documentNo: each.goodsIssueNo,
      lines: demandLinesOf([each.demandWorkOrders]),
      place: each.destination?.warehouseCode ?? '',
      at: each.issuedAt,
      issue: each.labelIssue,
      needsReason: each.labelIssue !== null,
    })),
    ...direct
      .filter((lot) => !splitIds.has(lot.lotId))
      .sort(byLocation)
      .map((lot): PrintLabel => ({
        kind: 'direct',
        key: `direct-${String(lot.lotId)}`,
        lot,
        item: lot.item,
        qty: lot.labelQty,
        uomCode: lot.uomCode,
        isQtyChanged: lot.labelQtyChanged,
        documentNo: lot.registrationNo,
        lines: '',
        place: placeViewOf(lot)?.name ?? '',
        at: lot.postedAt,
        issue: lot.labelIssue,
        needsReason: lot.labelIssue !== null,
      })),
  ];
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

export const matchesLabel = (label: PrintLabel, query: string): boolean =>
  label.kind === 'split'
    ? matchesSplitLot(label.lot, query)
    : label.kind === 'bundle'
      ? matchesBundle(label.bundle, query)
      : matchesDirectLot(label.lot, query);

export const findLabelByCode = (
  labels: readonly PrintLabel[],
  code: string,
): PrintLabel | undefined =>
  labels.find((label) =>
    label.kind === 'bundle' ? bundleQrContent(label.bundle) === code : label.lot.lotNo === code,
  ) ??
  labels.find(
    (label) => label.kind === 'bundle' && label.bundle.lots.some((lot) => lot.lotNo === code),
  );

export const pickedTogether = (labels: readonly PrintLabel[], label: PrintLabel): string[] =>
  label.kind === 'split'
    ? siblingIds(
        labels.flatMap((each) => (each.kind === 'split' ? [each.lot] : [])),
        label.lot,
      ).map(splitKey)
    : [label.key];

export const printSourcesOf = (labels: readonly PrintLabel[]) => ({
  split: sortForPrint(labels.flatMap((each) => (each.kind === 'split' ? [each.lot] : []))),
  bundle: labels
    .flatMap((each) => (each.kind === 'bundle' ? [each.bundle] : []))
    .sort(compareBundles),
  direct: labels.flatMap((each) => (each.kind === 'direct' ? [each.lot] : [])),
});

export const isRemaining = (label: PrintLabel): boolean =>
  label.kind === 'split' && isRemainingParent(label.lot);
