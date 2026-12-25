import type { DemandWorkOrder } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { formatBaseQty } from '../../patterns/package-qty';
import { demandLinesOf, destinationOf } from '../goods-issue-qr/label-parts';
import { BundleLabelSheet, SplitLabelSheet } from '../goods-issue-qr/label-sheets';
import { placeViewOf } from '../pop-direct-lot-label/direct-lots';
import { isRemaining, type PrintLabel } from './labels';

const t = messages.goodsIssueQr;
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
    const place = placeViewOf(label.lot);

    return [
      [t.pc.lotNo, label.lot.lotNo],
      [direct.table.lotType, direct.lotType[label.lot.lotTypeCode]],
      [direct.pc.registrationNo, label.documentNo],
      [direct.pc.placeName, orNone(place?.name ?? '')],
      [direct.pc.placeCode, orNone(place?.code ?? '')],
    ];
  }

  const source = label.kind === 'split' ? label.lot : label.bundle;
  const destination: Fact[] =
    source.destination === null ? [] : [[t.pc.destination, destinationOf(source.destination)]];

  if (label.kind === 'bundle') {
    return [
      [t.pc.issueNo, label.documentNo],
      ...workOrderFacts(source.demandWorkOrders),
      ...destination,
    ];
  }

  const { parentLot, location } = label.lot;

  return [
    ...(parentLot === null ? [] : [[t.pc.parentLot, parentLot.lotNo] as const]),
    ...(isRemaining(label) && location !== null
      ? [
          [
            t.pc.location,
            location.aliasName === null
              ? location.locationCode
              : `${location.aliasName} (${location.locationCode})`,
          ] as const,
        ]
      : []),
    ...workOrderFacts(source.demandWorkOrders),
    ...destination,
  ];
};

export const LabelDetail = ({ label }: { label: PrintLabel }) => (
  <>
    {label.kind === 'direct' ? null : (
      <figure className="psi-label-figure">
        {label.kind === 'split' ? (
          <SplitLabelSheet lot={label.lot} />
        ) : (
          <BundleLabelSheet bundle={label.bundle} />
        )}
      </figure>
    )}
    <dl className="psi-facts">
      <dt>{t.pc.item}</dt>
      <dd>{`${label.item.itemCode} ${label.item.itemName}`}</dd>
      <dt>{t.pc.qty}</dt>
      <dd>{formatBaseQty(label.qty, label.uomCode)}</dd>
      {factsOf(label).flatMap(([name, value]) => [
        <dt key={`${name}-name`}>{name}</dt>,
        <dd key={`${name}-value`}>{value}</dd>,
      ])}
      {label.kind === 'bundle' ? (
        <>
          <dt>{t.bundle.lots}</dt>
          <dd>
            <ul className="psi-lots" aria-label={t.bundle.lots}>
              {label.bundle.lots.map((lot) => (
                <li key={lot.lotId}>
                  <span>{lot.lotNo}</span>
                  <span>{formatBaseQty(lot.qty, label.uomCode)}</span>
                </li>
              ))}
            </ul>
          </dd>
        </>
      ) : null}
    </dl>
  </>
);
