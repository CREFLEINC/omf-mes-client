import type { DemandWorkOrder } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { locationMarkerLabel } from '../../patterns/location-label';
import { formatBaseQty } from '../../patterns/package-qty';
import { demandLinesOf, destinationOf } from '../goods-issue-qr/label-parts';
import { BundleLabelSheet, CartLabelSheet, SplitLabelSheet } from '../goods-issue-qr/label-sheets';
import { placeNameOf } from '../pop-direct-lot-label/direct-lots';
import { DirectLabelSheet } from '../pop-direct-lot-label/label-sheet';
import { isGroupRow, isRemaining, labelKeysOf, type PrintLabel } from './labels';

const t = messages.goodsIssueQr;
const print = messages.popLabelPrint;
const direct = messages.popDirectLotLabel;
const stock = messages.popStockInquiry;

type Fact = readonly [name: string, value: string];

const orNone = (value: string): string => (value === '' ? stock.none : value);

const workOrderFacts = (workOrders: readonly DemandWorkOrder[] | undefined): Fact[] =>
  workOrders === undefined || workOrders.length === 0
    ? []
    : [
        [t.pc.workOrder, workOrders.map((each) => each.workOrderNo).join(', ')],
        [t.pc.line, orNone(demandLinesOf([workOrders]))],
      ];

const factsOf = (label: PrintLabel): Fact[] => {
  if (label.kind === 'direct') {
    return [
      [t.pc.lotNo, label.lot.lotNo],
      [direct.table.lotType, direct.lotType[label.lot.lotTypeCode]],
      [direct.pc.registrationNo, label.documentNo],
      [direct.pc.placeName, orNone(placeNameOf(label.lot) ?? '')],
    ];
  }

  const source =
    label.kind === 'split' ? label.lot : label.kind === 'cart' ? label.cart : label.bundle;
  const destination: Fact[] =
    source.destination === null ? [] : [[t.pc.destination, destinationOf(source.destination)]];

  if (label.kind !== 'split') {
    return [
      ...(label.kind === 'cart' ? [[print.kind, print.cart(label.cart.cartNo)] as const] : []),
      [label.kind === 'cart' ? print.requestNo : t.pc.issueNo, label.documentNo],
      ...workOrderFacts(source.demandWorkOrders),
      ...destination,
    ];
  }

  const { parentLot, location } = label.lot;

  return [
    ...(isGroupRow(label)
      ? [[print.sheets, print.sheetCount(labelKeysOf(label).length)] as const]
      : []),
    ...(parentLot === null ? [] : [[t.pc.parentLot, parentLot.lotNo] as const]),
    ...(isRemaining(label) && location !== null
      ? [[t.pc.location, locationMarkerLabel(location)] as const]
      : []),
    ...workOrderFacts(source.demandWorkOrders),
    ...destination,
  ];
};

export const LabelDetail = ({ label }: { label: PrintLabel }) => {
  const lots =
    label.kind === 'bundle' ? label.bundle.lots : label.kind === 'cart' ? label.cart.lots : null;

  return (
    <>
      <figure className="psi-label-figure">
        {label.kind === 'split' ? (
          <SplitLabelSheet lot={label.lot} />
        ) : label.kind === 'bundle' ? (
          <BundleLabelSheet bundle={label.bundle} />
        ) : label.kind === 'cart' ? (
          <CartLabelSheet cart={label.cart} />
        ) : (
          <DirectLabelSheet lot={label.lot} />
        )}
      </figure>
      <dl className="psi-facts">
        <dt>{t.pc.item}</dt>
        <dd>{`${label.item.itemCode} ${label.item.itemName}`}</dd>
        <dt>{t.pc.qty}</dt>
        <dd>{formatBaseQty(label.qty, label.uomCode)}</dd>
        {factsOf(label).flatMap(([name, value]) => [
          <dt key={`${name}-name`}>{name}</dt>,
          <dd key={`${name}-value`}>{value}</dd>,
        ])}
        {lots === null ? null : (
          <>
            <dt>{t.bundle.lots}</dt>
            <dd>
              <ul className="psi-lots" aria-label={t.bundle.lots}>
                {lots.map((lot) => (
                  <li key={lot.lotId}>
                    <span>{lot.lotNo}</span>
                    <span>{formatBaseQty(lot.qty, label.uomCode)}</span>
                  </li>
                ))}
              </ul>
            </dd>
          </>
        )}
      </dl>
    </>
  );
};
