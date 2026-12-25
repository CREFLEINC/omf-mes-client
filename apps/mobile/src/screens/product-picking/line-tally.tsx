import type { ManagedWarehouse } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useEffect, useRef } from 'react';

import { FitName } from '../../patterns/fit-name';
import { rowNumberStyle } from '../../patterns/row-number';
import {
  activeLots,
  inTerminalScope,
  isInManagedWarehouse,
  lineTiles,
  warehouseTagOf,
  type ShipmentRequestLine,
} from './picking';
import '../../patterns/list-box.css';

const t = messages.productPicking.tally;
const tw = messages.productPicking.warehouse;

export interface LineTallyProps {
  lines: readonly ShipmentRequestLine[];
  managed?: readonly ManagedWarehouse[];
  itemOf: (line: ShipmentRequestLine) => { itemCode: string; itemName: string };
  uomOf: (uomId: number) => string;
  currentLineId: number | null;
  duplicateLineId: number | null;
  focusKey: number | null;
  onOpen: (lineId: number) => void;
}

export const LineTally = ({
  lines,
  managed = [],
  itemOf,
  uomOf,
  currentLineId,
  duplicateLineId,
  focusKey,
  onOpen,
}: LineTallyProps) => {
  const tableRef = useRef<HTMLTableElement>(null);

  useEffect(() => {
    if (focusKey === null) return;
    tableRef.current
      ?.querySelector("tr[data-current='true'], tr[data-duplicate='true']")
      ?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  }, [focusKey]);

  return (
    <section className="picking-tally" aria-label={t.title}>
      <h2 className="picking-tally__title">
        {t.title} <span className="picking-tally__total">{t.total(lines.length)}</span>
      </h2>
      <div className="list-box">
        <table
          ref={tableRef}
          className="picking-tally__table"
          style={rowNumberStyle(Math.max(0, ...lines.map((line) => line.lineNo)))}
        >
          <colgroup>
            <col className="picking-tally__col-no" />
            <col />
            <col className="picking-tally__col-lots" />
            <col className="picking-tally__col-qty" />
          </colgroup>
          <thead>
            <tr>
              <th scope="col">{t.columns.no}</th>
              <th scope="col">{t.columns.item}</th>
              <th scope="col">{t.columns.lots}</th>
              <th scope="col">{t.columns.qty}</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((line) => {
              const item = itemOf(line);
              const live = activeLots(line);
              const rejected = live.filter((lot) => lot.oqcLotStatus === 'REJECTED').length;
              const tiles = lineTiles(line);
              const mine = inTerminalScope(line);
              const tag = warehouseTagOf(line, tw);

              if (!mine) {
                const reason = isInManagedWarehouse(line, managed)
                  ? 'MANAGED_WAREHOUSE'
                  : line.outOfScopeReason === 'OTHER_WAREHOUSE'
                    ? 'OTHER_WAREHOUSE'
                    : 'OTHER_PLANT';

                return (
                  <tr
                    key={line.shipmentRequestLineId}
                    data-out-of-scope="true"
                    data-reached={tiles.kind === 'over'}
                  >
                    <td className="picking-tally__no">{line.lineNo}</td>
                    <td className="picking-tally__item">
                      <span className="picking-tally__code">{item.itemCode}</span>
                      <span className="picking-tally__scope">{tw[reason](tag)}</span>
                    </td>
                    <td className="picking-tally__num picking-tally__lots">{live.length}</td>
                    <td className="picking-tally__num">
                      {String(tiles.picked)}
                      <small>
                        /{String(tiles.target)} {uomOf(line.uomId)}
                      </small>
                    </td>
                  </tr>
                );
              }

              return (
                <tr
                  key={line.shipmentRequestLineId}
                  data-current={line.shipmentRequestLineId === currentLineId}
                  data-duplicate={line.shipmentRequestLineId === duplicateLineId}
                  data-reached={tiles.kind === 'over'}
                >
                  <td className="picking-tally__no">{line.lineNo}</td>
                  <td className="picking-tally__item">
                    <button
                      type="button"
                      className="picking-tally__open"
                      aria-label={t.open(item.itemCode, item.itemName)}
                      onClick={() => {
                        onOpen(line.shipmentRequestLineId);
                      }}
                    >
                      <span className="picking-tally__code">
                        {item.itemCode}
                        {rejected === 0 ? null : (
                          <span className="picking-tally__rejected">{t.rejected(rejected)}</span>
                        )}
                      </span>
                      <FitName
                        className="picking-tally__name"
                        text={item.itemName}
                        min={7}
                        lines={1}
                        whole
                      />
                      <span
                        className="picking-tally__warehouse"
                        data-unassigned={line.warehouse === null || line.warehouse === undefined}
                      >
                        {tag}
                      </span>
                    </button>
                  </td>
                  <td className="picking-tally__num picking-tally__lots">{live.length}</td>
                  <td className="picking-tally__num">
                    {String(tiles.picked)}
                    <small>
                      /{String(tiles.target)} {uomOf(line.uomId)}
                    </small>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
};
