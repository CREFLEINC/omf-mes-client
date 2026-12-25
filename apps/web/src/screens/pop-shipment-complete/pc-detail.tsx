import { messages } from '@omf-mes/i18n';
import { useState, type ReactNode } from 'react';

import { formatQty } from '../../patterns/package-qty';
import {
  PcGrid,
  PcItemSpec,
  PcSection,
  PcSplit,
  pcMidColumn,
  pcQtyColumn,
  pcTextColumn,
  type PcColumn,
} from '../../patterns/pop-pc';
import { puCx } from '../../patterns/pop-uniform';
import { judgmentText, reasonOf, targetOf } from './confirm-view';
import {
  OQC_TONE,
  blockedTargetsOf,
  groupBlockers,
  overText,
  qtyWithUom,
  splitLotsOf,
  uomOf,
  type ChipTone,
  type Completion,
  type CompletionLine,
  type CompletionLot,
} from './model';

const t = messages.popShipmentComplete;
const stock = messages.popStockInquiry;

const TONE_CLASS: Partial<Record<ChipTone, string>> = { warning: 'psi-warn', error: 'psi-bad' };

const warehouseText = (line: CompletionLine): string =>
  line.warehouse == null
    ? t.bu012.warehouseUnassigned
    : t.bu012.warehouse(line.warehouse.warehouseName, line.warehouse.plantName);

const Fact = ({
  label,
  isWide = false,
  children,
}: {
  label: string;
  isWide?: boolean;
  children: string;
}): ReactNode => (
  <>
    <dt>{label}</dt>
    <dd className={puCx(isWide && 'is-wide')} title={children}>
      {children}
    </dd>
  </>
);

export const PcDetail = ({ completion }: { completion: Completion }) => {
  const [lineNo, setLineNo] = useState<number | null>(null);
  const groups = groupBlockers(completion.blockers);
  const targets = blockedTargetsOf(completion);
  const splitLots = splitLotsOf(completion);
  const lots =
    lineNo === null ? completion.lots : completion.lots.filter((lot) => lot.lineNo === lineNo);
  const replaced =
    completion.replacedLots.length === 0
      ? null
      : t.lots.replaced(
          completion.replacedLots.length,
          completion.replacedLots
            .map((lot) => t.lots.replacedLot(lot.lotNo, judgmentText(lot.judgment)))
            .join(', '),
        );

  const lineColumns: PcColumn<CompletionLine>[] = [
    pcMidColumn('lineNo', t.lines.columns.lineNo, 48, (line) => (
      <span className={puCx(targets.lineNos.has(line.lineNo) && 'psi-bad')}>{line.lineNo}</span>
    )),
    pcQtyColumn('target', t.pc.target, 80, (line) => formatQty(line.targetQty)),
    pcQtyColumn('picked', t.pc.picked, 80, (line) => (
      <span className={puCx(line.pickedQty < line.targetQty && 'psi-bad')}>
        {formatQty(line.pickedQty)}
      </span>
    )),
    pcQtyColumn('over', t.pc.over, 72, (line) => (
      <span className={puCx(line.overQty > 0 && 'psi-warn')}>{overText(line.overQty)}</span>
    )),
    pcMidColumn('uom', stock.columns.uom, 52, (line) => line.uomCode),
    pcTextColumn('itemCode', stock.columns.itemCode, 130, (line) => line.itemCode),
    pcTextColumn('itemName', stock.columns.itemName, undefined, (line) => line.itemName),
    {
      key: 'itemSpec',
      header: messages.common.itemSpec,
      width: 130,
      render: (line) => <PcItemSpec of={{ itemCode: line.itemCode }} />,
    },
    pcQtyColumn('lotCount', t.lines.columns.lotCount, 64, (line) => formatQty(line.lotCount)),
    pcTextColumn('warehouse', t.bu012.warehouseColumn, 170, warehouseText),
  ];

  const lotColumns: PcColumn<CompletionLot>[] = [
    {
      ...pcTextColumn<CompletionLot>('lotNo', t.lots.columns.lotNo, undefined, (lot) => lot.lotNo),
      render: (lot) => (
        <span className={puCx(targets.lotNos.has(lot.lotNo) && 'psi-bad')}>{lot.lotNo}</span>
      ),
    },
    pcMidColumn('oqc', t.lots.columns.oqc, 88, (lot) =>
      lot.oqcLotStatus === null ? (
        t.lots.none
      ) : (
        <span className={TONE_CLASS[OQC_TONE[lot.oqcLotStatus]]}>
          {t.lots.oqc[lot.oqcLotStatus]}
        </span>
      ),
    ),
    pcQtyColumn('qty', t.lots.columns.qty, 80, (lot) => formatQty(lot.qty)),
    pcMidColumn('uom', stock.columns.uom, 52, (lot) => lot.uomCode),
    pcMidColumn('lineNo', t.lines.columns.lineNo, 48, (lot) => lot.lineNo),
    pcTextColumn(
      'managementCode',
      t.lots.columns.managementCode,
      116,
      (lot) => lot.managementCode || t.lots.none,
    ),
  ];

  return (
    <div className="psc-pc-detail">
      <dl className="psc-pc-facts" aria-label={t.head.band}>
        <Fact label={t.head.customer}>
          {t.head.named(completion.customer.partnerName, completion.customer.partnerCode)}
        </Fact>
        <Fact label={t.head.shipTo}>
          {t.head.named(completion.shipTo.partnerName, completion.shipTo.partnerCode)}
        </Fact>
        <Fact label={t.head.salesOrder}>{completion.salesOrderNo ?? t.head.noSalesOrder}</Fact>
        <Fact label={t.bu012.businessUnit}>
          {completion.businessUnit?.businessUnitName ?? t.bu012.noBusinessUnit}
        </Fact>
        <Fact label={t.warehouses.heading} isWide>
          {completion.warehouses
            .map((warehouse) =>
              t.result.warehouseValue(
                t.head.named(warehouse.warehouseName, warehouse.warehouseCode),
                qtyWithUom(warehouse.qty, uomOf(completion)),
              ),
            )
            .join(', ') || t.head.none}
        </Fact>
      </dl>
      {groups.length === 0 && splitLots.length === 0 ? null : (
        <ul className="psc-pc-reasons">
          {groups.map((group) => {
            const reason = reasonOf(completion, group);
            const target = targetOf(completion, group);

            return (
              <li key={group.code} role="alert">
                <b className="psi-bad">{reason.title}</b>
                {target === '' ? null : (
                  <span className="psi-note" title={target}>
                    {target}
                  </span>
                )}
                <span className="psi-note" title={reason.hint}>
                  {reason.hint}
                </span>
              </li>
            );
          })}
          {splitLots.map((lotNo) => (
            <li key={lotNo} className="psi-note">
              {t.warehouses.splitLot(lotNo)}
            </li>
          ))}
        </ul>
      )}
      <PcSplit axis="x" name="shipment-complete:lots" className="is-shipment">
        <PcSection title={t.lines.heading}>
          <PcGrid
            label={t.lines.caption}
            storageKey="omf-mes:pop-pc:columns:shipment-complete-lines"
            columns={lineColumns}
            rows={completion.lines}
            rowKey={(line) => String(line.shipmentRequestLineId)}
            isCurrent={(line) => line.lineNo === lineNo}
            isLoading={false}
            onRowClick={(line) => {
              setLineNo(line.lineNo === lineNo ? null : line.lineNo);
            }}
            empty={null}
          />
        </PcSection>
        <PcSection
          title={t.lots.title}
          head={
            replaced === null ? null : (
              <span className="psi-note" title={replaced}>
                {replaced}
              </span>
            )
          }
        >
          <PcGrid
            label={t.lots.caption}
            storageKey="omf-mes:pop-pc:columns:shipment-complete-lots"
            columns={lotColumns}
            rows={lots}
            rowKey={(lot) => String(lot.shipmentRequestLotId)}
            rowClass={() => 'is-fixed'}
            isLoading={false}
            empty={t.lots.empty}
          />
        </PcSection>
      </PcSplit>
    </div>
  );
};
