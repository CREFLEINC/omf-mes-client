import {
  requestNoOf,
  type LabelStateCode,
  type PickingCart,
  type PrintLabelRow,
} from '@omf-mes/api-client';

import { compareBundles, type GoodsIssueBundle } from '../goods-issue-qr/bundles';
import { compareCarts } from '../goods-issue-qr/carts';
import { demandLinesOf, destinationLocationOf } from '../goods-issue-qr/label-parts';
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
  locationNameOf,
  type DirectRegistrationLot,
} from '../pop-direct-lot-label/direct-lots';

export const LABEL_KINDS = ['split', 'cart', 'bundle', 'direct'] as const;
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
  warehouse: string;
  location: string;
  at: string;
  issue: SplitMaterialLot['labelIssue'];
  needsReason: boolean;
}

export type PrintLabel = LabelCommon &
  (
    | {
        kind: 'split';
        lot: SplitMaterialLot;
        splitNo: number | null;
        siblingLotIds: number[];
        isGroup: boolean;
      }
    | { kind: 'bundle'; bundle: GoodsIssueBundle }
    | { kind: 'cart'; cart: PickingCart }
    | { kind: 'direct'; lot: DirectRegistrationLot }
  );

export const splitKey = (lotId: number): string => `split-${String(lotId)}`;

const placeOf = (
  destination: SplitMaterialLot['destination'],
): Pick<LabelCommon, 'warehouse' | 'location'> => ({
  warehouse: destination?.warehouseCode ?? '',
  location: destination === null ? '' : destinationLocationOf(destination),
});

export const toPrintLabel = (row: PrintLabelRow): PrintLabel => {
  if (row.kind === 'SPLIT') {
    const lot = row.split;
    const groupQty = row.siblingLotIds.length > 1 ? (row.groupQty ?? null) : null;
    const isGroup = groupQty !== null;

    return {
      kind: 'split',
      key: isGroup ? `group-${splitKey(lot.lotId)}` : splitKey(lot.lotId),
      state: row.labelState,
      lot,
      splitNo: row.splitNo,
      siblingLotIds: row.siblingLotIds,
      isGroup,
      item: lot.item,
      qty: groupQty ?? lot.qty,
      uomCode: lot.uomCode,
      isQtyChanged: !isGroup && lot.labelQtyChanged,
      documentNo: sourceOf(lot)?.no ?? '',
      lines: demandLinesOf([lot.demandWorkOrders]),
      ...placeOf(lot.destination),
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
      ...placeOf(bundle.destination),
      at: bundle.issuedAt,
      issue: bundle.labelIssue,
      needsReason: bundle.labelIssue !== null,
    };
  }

  if (row.kind === 'CART') {
    const { cart } = row;

    return {
      kind: 'cart',
      key: `cart-${String(cart.pickingCartId)}`,
      state: row.labelState,
      cart,
      item: cart.item,
      qty: cart.qty,
      uomCode: cart.uomCode,
      isQtyChanged: false,
      documentNo: requestNoOf(cart),
      lines: demandLinesOf([cart.demandWorkOrders]),
      ...placeOf(cart.destination),
      at: cart.labelIssue?.lastIssuedAt ?? '',
      issue: cart.labelIssue,
      needsReason: cart.labelIssue !== null,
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
    warehouse: lot.warehouseCode ?? '',
    location: locationNameOf(lot) ?? '',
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

      return left.warehouse.localeCompare(right.warehouse, 'en-US', { numeric: true });
    }
    const byTime = labelTimeOf(left, isPrinted).localeCompare(labelTimeOf(right, isPrinted));

    return order === 'oldest' ? byTime : -byTime;
  });

export const printSourcesOf = (labels: readonly PrintLabel[]) => ({
  split: sortForPrint(labels.flatMap((each) => (each.kind === 'split' ? [each.lot] : []))),
  bundle: labels
    .flatMap((each) => (each.kind === 'bundle' ? [each.bundle] : []))
    .sort(compareBundles),
  cart: labels.flatMap((each) => (each.kind === 'cart' ? [each.cart] : [])).sort(compareCarts),
  direct: labels.flatMap((each) => (each.kind === 'direct' ? [each.lot] : [])),
});

export const isRemaining = (label: PrintLabel): boolean =>
  label.kind === 'split' && isRemainingParent(label.lot);

export const isGroupRow = (
  label: PrintLabel,
): label is Extract<PrintLabel, { kind: 'split' }> & { isGroup: true } =>
  label.kind === 'split' && label.isGroup;

export const labelKeysOf = (row: PrintLabel): string[] =>
  isGroupRow(row) ? row.siblingLotIds.map(splitKey) : [row.key];

export const holdsLabel = (row: PrintLabel, key: string | null): boolean =>
  key !== null && (row.key === key || labelKeysOf(row).includes(key));
