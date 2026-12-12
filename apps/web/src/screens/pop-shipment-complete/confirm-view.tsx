import { messages } from '@omf-mes/i18n';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

import {
  PuBand,
  PuChip,
  PuCount,
  PuIcon,
  PuNote,
  PuPager,
  PuSection,
  useFitPages,
  type PuChipTone,
  type PuIconName,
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

const reasonOf = (completion: Completion, group: BlockerGroup): { title: string; hint: string } => {
  if (group.code === 'PICKING_SHORT' && group.lineNos.length === 0) return t.blockers.noPickedLot;
  if (
    group.code === 'PICKING_SHORT' &&
    completion.lines.some((line) => line.warehouse !== null && line.warehouse !== undefined)
  ) {
    return { title: t.blockers.PICKING_SHORT.title, hint: t.bu012.pickingShortHint };
  }
  return t.blockers[group.code];
};

const targetOf = (completion: Completion, group: BlockerGroup): string => {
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

const bandLabel = (icon: PuIconName, text: string): ReactNode => (
  <>
    <PuIcon name={icon} />
    {text}
  </>
);

const judgmentText = (judgment: string | null): string | null =>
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
  const tablesRef = useRef<HTMLDivElement>(null);
  const [overflowed, setOverflowed] = useState(false);
  const single = !overflowed;
  const lotPage = useFitPages(completion.lots, { table: true, enabled: !single });
  useLayoutEffect(() => {
    const scroller = tablesRef.current?.parentElement ?? null;
    if (single && scroller !== null && scroller.scrollHeight > scroller.clientHeight + 1) {
      setOverflowed(true);
    }
  });

  return (
    <>
      <section className="pu-band-stack is-fluid psc-band" aria-label={t.head.request}>
        <PuBand
          grid={3}
          label={t.head.band}
          items={[
            {
              label: bandLabel('file', t.head.request),
              value: <span className="pu-mono">{completion.shipmentRequestNo}</span>,
            },
            {
              label: bandLabel('shield', t.head.status),
              value: (
                <PuChip tone={blocked ? 'bad' : 'ok'}>
                  {blocked ? t.head.blocked : t.head.ready}
                </PuChip>
              ),
            },
            {
              label: bandLabel('list', t.bu012.businessUnit),
              value: completion.businessUnit?.businessUnitName ?? t.bu012.noBusinessUnit,
            },
            {
              label: bandLabel('list', t.head.customer),
              value: t.head.named(completion.customer.partnerName, completion.customer.partnerCode),
            },
            {
              label: bandLabel('list', t.head.shipTo),
              value: t.head.named(completion.shipTo.partnerName, completion.shipTo.partnerCode),
            },
            {
              label: bandLabel('file', t.head.salesOrder),
              value: completion.salesOrderNo ?? t.head.noSalesOrder,
            },
            {
              label: bandLabel('pin', t.warehouses.heading),
              wide: true,
              value:
                completion.warehouses.length === 0 ? (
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
                              .filter(
                                (line) => line.warehouse?.warehouseId === warehouse.warehouseId,
                              )
                              .map((line) => String(line.lineNo))
                              .join(', ') || '-',
                          )}
                        </span>
                      </span>
                    ))}
                  </span>
                ),
            },
          ]}
        />
        {splitLots.map((lotNo) => (
          <PuNote key={lotNo}>{t.warehouses.splitLot(lotNo)}</PuNote>
        ))}
      </section>

      {blocked && (
        <PuSection grow={false} title={t.blockers.heading} label={t.blockers.heading}>
          {groups.map((group) => {
            const reason = reasonOf(completion, group);
            const target = targetOf(completion, group);
            return (
              <PuNote key={group.code} tone="bad">
                <b>{reason.title}</b>
                {target !== '' && <span> {target}</span>}
                <span> {reason.hint}</span>
              </PuNote>
            );
          })}
        </PuSection>
      )}

      <div ref={tablesRef} className={single ? 'psc-tables' : 'psc-tables is-paged'}>
        <div className="psc-col">
          <PuSection grow={false} title={t.lines.heading} label={t.lines.heading}>
            <div className="pu-table-wrap">
              <table className="pu-table" aria-label={t.lines.caption}>
                <thead>
                  <tr>
                    <th scope="col" className="fit psc-c">
                      {t.lines.columns.lineNo}
                    </th>
                    <th scope="col">{t.lines.columns.item}</th>
                    <th scope="col">{t.bu012.warehouseColumn}</th>
                    <th scope="col" className="fit psc-c">
                      {t.lines.columns.target}
                    </th>
                    <th scope="col" className="fit psc-c">
                      {t.lines.columns.picked}
                    </th>
                    <th scope="col" className="fit psc-c">
                      {t.lines.columns.over}
                    </th>
                    <th scope="col" className="fit psc-c">
                      {t.lines.columns.lotCount}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {completion.lines.map((line) => (
                    <tr
                      key={line.shipmentRequestLineId}
                      className={targets.lineNos.has(line.lineNo) ? 'psc-row-blocked' : undefined}
                    >
                      <td className="fit psc-c">{line.lineNo}</td>
                      <td className="psc-name" title={`${line.itemCode} ${line.itemName}`}>
                        <b className="pu-mono psc-nowrap">{line.itemCode}</b> {line.itemName}
                      </td>
                      <td>
                        {line.warehouse === null || line.warehouse === undefined
                          ? t.bu012.warehouseUnassigned
                          : t.bu012.warehouse(
                              line.warehouse.warehouseName,
                              line.warehouse.plantName,
                            )}
                      </td>
                      <td className="fit psc-c">{qtyWithUom(line.targetQty, line.uomCode)}</td>
                      <td className="fit psc-c">
                        {line.pickedQty === line.targetQty ? (
                          <span className="psc-match">
                            {qtyWithUom(line.pickedQty, line.uomCode)}
                            <span role="img" aria-label={t.lines.matched}>
                              <PuIcon name="ok" />
                            </span>
                          </span>
                        ) : (
                          qtyWithUom(line.pickedQty, line.uomCode)
                        )}
                      </td>
                      <td
                        className={line.overQty > 0 ? 'fit psc-c psc-over' : 'fit psc-c psc-zero'}
                      >
                        {overText(line.overQty, line.uomCode)}
                      </td>
                      <td className="fit psc-c">{line.lotCount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </PuSection>
        </div>

        <PuSection
          split
          title={
            <>
              {t.lots.title}
              {completion.lots.length > 0 && (
                <>
                  {' '}
                  <PuCount tone="primary">{completion.lots.length}</PuCount>
                </>
              )}
            </>
          }
          label={t.lots.title}
        >
          {completion.lots.length === 0 ? (
            <p className="psc-empty-row">{t.lots.empty}</p>
          ) : (
            <div ref={lotPage.fitRef} className="pu-fit">
              <div className="pu-table-wrap">
                <table className="pu-table" aria-label={t.lots.caption}>
                  <thead>
                    <tr>
                      <th scope="col">{t.lots.columns.lotNo}</th>
                      <th scope="col" className="fit psc-c">
                        {t.lots.columns.qty}
                      </th>
                      <th scope="col" className="fit psc-c">
                        {t.lots.columns.oqc}
                      </th>
                      <th scope="col" className="fit">
                        {t.lots.columns.managementCode}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {lotPage.items.map((lot) => (
                      <tr
                        key={lot.shipmentRequestLotId}
                        className={targets.lotNos.has(lot.lotNo) ? 'psc-row-blocked' : undefined}
                      >
                        <td className="pu-mono psc-lot-no">{lot.lotNo}</td>
                        <td className="fit psc-c">{qtyWithUom(lot.qty, lot.uomCode)}</td>
                        <td className="fit psc-c">
                          {lot.oqcLotStatus !== null && (
                            <PuChip tone={PU_TONE[OQC_TONE[lot.oqcLotStatus]]}>
                              {t.lots.oqc[lot.oqcLotStatus]}
                            </PuChip>
                          )}
                        </td>
                        <td className="fit pu-mono psc-code">
                          {lot.managementCode === null || lot.managementCode === ''
                            ? t.lots.none
                            : lot.managementCode}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
          <PuPager
            total={lotPage.total}
            page={lotPage.page}
            pages={lotPage.pages}
            onPage={lotPage.setPage}
            label={t.lots.title}
          />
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
