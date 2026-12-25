import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import {
  PuChip,
  PuCount,
  PuEmpty,
  PuIcon,
  PuItemName,
  PuLotNo,
  PuNote,
  PuScrollList,
  PuSection,
  type PuChipTone,
} from '../../patterns/pop-uniform';
import {
  OQC_TONE,
  blockedTargetsOf,
  groupBlockers,
  overText,
  qtyWithUom,
  splitLotsOf,
  type BlockerGroup,
  type ChipTone,
  type Completion,
} from './model';

const t = messages.popShipmentComplete;

const PU_TONE: Record<ChipTone, PuChipTone> = {
  idle: 'idle',
  info: 'info',
  success: 'ok',
  warning: 'warn',
  error: 'bad',
};

export const reasonOf = (
  completion: Completion,
  group: BlockerGroup,
): { title: string; hint: string } => {
  if (group.code === 'PICKING_SHORT' && group.lineNos.length === 0) return t.blockers.noPickedLot;
  if (
    group.code === 'PICKING_SHORT' &&
    completion.lines.some((line) => line.warehouse !== null && line.warehouse !== undefined)
  ) {
    return { title: t.blockers.PICKING_SHORT.title, hint: t.bu012.pickingShortHint };
  }
  return t.blockers[group.code];
};

export const targetOf = (completion: Completion, group: BlockerGroup): string => {
  const lines = group.lineNos.map((lineNo) => {
    const line = completion.lines.find((candidate) => candidate.lineNo === lineNo);
    if (line === undefined) return t.blockers.lineOnly(lineNo);
    if (group.code !== 'PICKING_SHORT') return `${t.blockers.lineOnly(lineNo)} ${line.itemCode}`;
    return line.warehouse === null || line.warehouse === undefined
      ? t.blockers.line(
          lineNo,
          line.itemCode,
          qtyWithUom(line.pickedQty, line.uomCode),
          qtyWithUom(line.targetQty, line.uomCode),
        )
      : t.bu012.pickingShortLine(
          lineNo,
          line.itemCode,
          t.bu012.warehouse(line.warehouse.warehouseName, line.warehouse.plantName),
          qtyWithUom(line.pickedQty, line.uomCode),
          qtyWithUom(line.targetQty, line.uomCode),
        );
  });

  return [...lines, ...group.lotNos].join(', ');
};

const Fact = ({
  label,
  wide = false,
  children,
}: {
  label: string;
  wide?: boolean;
  children: ReactNode;
}) => (
  <div className={wide ? 'kv wide' : 'kv'}>
    <span>{label}</span>
    <b>{children}</b>
  </div>
);

export const judgmentText = (judgment: string | null): string | null =>
  judgment !== null && judgment in t.lots.oqc
    ? t.lots.oqc[judgment as keyof typeof t.lots.oqc]
    : judgment;

export interface ConfirmViewProps {
  completion: Completion;
}

export const ConfirmView = ({ completion }: ConfirmViewProps) => {
  const groups = groupBlockers(completion.blockers);
  const blocked = groups.length > 0;
  const targets = blockedTargetsOf(completion);
  const splitLots = splitLotsOf(completion);
  const blockedLine = completion.lines.find((line) => targets.lineNos.has(line.lineNo));
  const blockedLot = completion.lots.find((lot) => targets.lotNos.has(lot.lotNo));

  return (
    <>
      <section className="psc-head" aria-label={t.head.request}>
        <div className="psc-facts" role="group" aria-label={t.head.band}>
          <Fact label={t.head.status}>
            <PuChip tone={blocked ? 'bad' : 'ok'}>{blocked ? t.head.blocked : t.head.ready}</PuChip>
          </Fact>
          <Fact label={t.head.customer}>
            {t.head.named(completion.customer.partnerName, completion.customer.partnerCode)}
          </Fact>
          <Fact label={t.head.shipTo}>
            {t.head.named(completion.shipTo.partnerName, completion.shipTo.partnerCode)}
          </Fact>
          <Fact label={t.head.request}>{completion.shipmentRequestNo}</Fact>
          <Fact label={t.head.salesOrder}>{completion.salesOrderNo ?? t.head.noSalesOrder}</Fact>
          <Fact label={t.bu012.businessUnit}>
            {completion.businessUnit?.businessUnitName ?? t.bu012.noBusinessUnit}
          </Fact>
          <Fact wide label={t.warehouses.heading}>
            {completion.warehouses.length === 0 ? (
              t.head.none
            ) : (
              <span className="psc-wh-chips">
                {completion.warehouses.map((warehouse) => (
                  <span key={warehouse.warehouseId} className="psc-wh-chip">
                    {t.head.named(warehouse.warehouseName, warehouse.warehouseCode)}{' '}
                    <span>
                      {t.bu012.warehouseLines(
                        warehouse.plantName,
                        completion.lines
                          .filter((line) => line.warehouse?.warehouseId === warehouse.warehouseId)
                          .map((line) => String(line.lineNo))
                          .join(', ') || '-',
                      )}
                    </span>
                  </span>
                ))}
              </span>
            )}
          </Fact>
        </div>
        {splitLots.map((lotNo) => (
          <PuNote key={lotNo}>{t.warehouses.splitLot(lotNo)}</PuNote>
        ))}
      </section>

      {blocked && (
        <section className="psc-blockers" aria-label={t.blockers.heading}>
          <h2>{t.blockers.heading}</h2>
          <div>
            {groups.map((group) => {
              const reason = reasonOf(completion, group);
              const target = targetOf(completion, group);
              return (
                <p key={group.code} role="alert">
                  <b>{reason.title}</b>
                  {target !== '' && <span>{target}</span>}
                  <span>{reason.hint}</span>
                </p>
              );
            })}
          </div>
        </section>
      )}

      <div className="psc-tables">
        <PuSection label={t.lines.heading}>
          <PuScrollList
            className="table"
            label={t.lines.heading}
            heading={<h2>{t.lines.heading}</h2>}
            total={completion.lines.length}
            revealKey={blockedLine?.shipmentRequestLineId ?? null}
          >
            <table className="pu-table lg" aria-label={t.lines.caption}>
              <colgroup>
                <col className="psc-col-no" />
                <col />
                <col className="psc-col-warehouse" />
                <col className="psc-col-qty" />
                <col className="psc-col-qty" />
                <col className="psc-col-over" />
                <col className="psc-col-count" />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col">{t.lines.columns.lineNo}</th>
                  <th scope="col">{t.lines.columns.item}</th>
                  <th scope="col">{t.bu012.warehouseColumn}</th>
                  <th scope="col">{t.lines.columns.target}</th>
                  <th scope="col">{t.lines.columns.picked}</th>
                  <th scope="col">{t.lines.columns.over}</th>
                  <th scope="col">{t.lines.columns.lotCount}</th>
                </tr>
              </thead>
              <tbody>
                {completion.lines.map((line) => (
                  <tr
                    key={line.shipmentRequestLineId}
                    data-scroll-row={line.shipmentRequestLineId}
                    className={targets.lineNos.has(line.lineNo) ? 'psc-row-blocked' : undefined}
                  >
                    <td className="mid">{line.lineNo}</td>
                    <td>
                      <PuItemName code={line.itemCode} name={line.itemName} />
                    </td>
                    <td className="psc-wrap">
                      {line.warehouse === null || line.warehouse === undefined
                        ? t.bu012.warehouseUnassigned
                        : t.bu012.warehouse(line.warehouse.warehouseName, line.warehouse.plantName)}
                    </td>
                    <td className="num">{qtyWithUom(line.targetQty, line.uomCode)}</td>
                    <td className="num">
                      {line.pickedQty === line.targetQty ? (
                        <span className="psc-match">
                          <span role="img" aria-label={t.lines.matched}>
                            <PuIcon name="ok" />
                          </span>
                          <b>{qtyWithUom(line.pickedQty, line.uomCode)}</b>
                        </span>
                      ) : (
                        <b>{qtyWithUom(line.pickedQty, line.uomCode)}</b>
                      )}
                    </td>
                    <td className={line.overQty > 0 ? 'num psc-over' : 'num psc-zero'}>
                      {overText(line.overQty, line.uomCode)}
                    </td>
                    <td className="mid">{line.lotCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </PuScrollList>
        </PuSection>

        <PuSection label={t.lots.title}>
          {completion.lots.length === 0 ? (
            <>
              <h2>{t.lots.title}</h2>
              <PuEmpty icon="list" title={t.lots.empty} />
            </>
          ) : (
            <PuScrollList
              className="table"
              label={t.lots.title}
              heading={
                <h2>
                  {t.lots.title} <PuCount>{completion.lots.length}</PuCount>
                </h2>
              }
              total={completion.lots.length}
              revealKey={blockedLot?.shipmentRequestLotId ?? null}
            >
              <table className="pu-table lg psc-lots" aria-label={t.lots.caption}>
                <colgroup>
                  <col />
                  <col className="psc-col-qty" />
                  <col className="psc-col-oqc" />
                  <col className="psc-col-code" />
                </colgroup>
                <thead>
                  <tr>
                    <th scope="col">{t.lots.columns.lotNo}</th>
                    <th scope="col">{t.lots.columns.qty}</th>
                    <th scope="col">{t.lots.columns.oqc}</th>
                    <th scope="col">{t.lots.columns.managementCode}</th>
                  </tr>
                </thead>
                <tbody>
                  {completion.lots.map((lot) => (
                    <tr
                      key={lot.shipmentRequestLotId}
                      data-scroll-row={lot.shipmentRequestLotId}
                      className={targets.lotNos.has(lot.lotNo) ? 'psc-row-blocked' : undefined}
                    >
                      <td>
                        <PuLotNo lotNo={lot.lotNo} />
                      </td>
                      <td className="num">
                        <b>{qtyWithUom(lot.qty, lot.uomCode)}</b>
                      </td>
                      <td className="mid">
                        {lot.oqcLotStatus !== null && (
                          <PuChip tone={PU_TONE[OQC_TONE[lot.oqcLotStatus]]}>
                            {t.lots.oqc[lot.oqcLotStatus]}
                          </PuChip>
                        )}
                      </td>
                      <td className="mid psc-wrap">
                        {lot.managementCode === null || lot.managementCode === ''
                          ? t.lots.none
                          : lot.managementCode}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </PuScrollList>
          )}
          {completion.replacedLots.length > 0 && (
            <PuNote>
              {t.lots.replaced(
                completion.replacedLots.length,
                completion.replacedLots
                  .map((lot) => t.lots.replacedLot(lot.lotNo, judgmentText(lot.judgment)))
                  .join(', '),
              )}
            </PuNote>
          )}
        </PuSection>
      </div>
    </>
  );
};
