import type { ManagedWarehouse } from '@omf-mes/api-client';
import { Icon, IconButton } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useRef } from 'react';

import { fillAboveBarRef, fillHeightRef } from '../../patterns/fill-height';
import { FitName } from '../../patterns/fit-name';
import { ProgressText } from '../../patterns/work-card';
import {
  activeLots,
  hasRemaining,
  inTerminalScope,
  isInManagedWarehouse,
  lineTiles,
  warehouseTagOf,
  type ShipmentRequestLine,
} from './picking';
import { placeNamesOf, type PickPlaces } from './places';
import '../../patterns/list-box.css';

const t = messages.productPicking.tally;
const tp = messages.productPicking.place;
const tw = messages.productPicking.warehouse;

export interface LineTallyProps {
  lines: readonly ShipmentRequestLine[];
  managed?: readonly ManagedWarehouse[];
  placesOf: (line: ShipmentRequestLine) => PickPlaces;
  fillAboveBar: boolean;
  itemOf: (line: ShipmentRequestLine) => { itemCode: string; itemName: string };
  uomOf: (uomId: number) => string;
  currentLineId: number | null;
  warnedLineId: number | null;
  focusKey: number | null;
  onShowCode: () => void;
  onOpen: (lineId: number) => void;
}

const PlaceText = ({ places }: { places: PickPlaces }) => {
  switch (places.kind) {
    case 'none':
    case 'loading':
      return null;
    case 'failed':
      return <small className="picking-tally__place-note">{tp.failed}</small>;
    case 'ready': {
      const [first, ...more] = placeNamesOf(places.stocks);

      if (places.stocks.length === 0) {
        return (
          <small className="picking-tally__place-note" data-tone="warning">
            {tp.noStock}
          </small>
        );
      }
      if (first === undefined) {
        return <small className="picking-tally__place-note">{tp.unknown}</small>;
      }

      return (
        <span className="picking-tally__at">
          <FitName text={first} min={11} lines={1} />
          {more.length === 0 ? null : <small>{tp.more(more.length)}</small>}
        </span>
      );
    }
  }
};

export const LineTally = ({
  lines,
  managed = [],
  placesOf,
  fillAboveBar,
  itemOf,
  uomOf,
  currentLineId,
  warnedLineId,
  focusKey,
  onShowCode,
  onOpen,
}: LineTallyProps) => {
  const tableRef = useRef<HTMLTableElement>(null);
  const mine = lines.filter(inTerminalScope);
  const doneCount = mine.filter((line) => !hasRemaining(line)).length;
  const isSeveralWarehouses =
    new Set(mine.map((line) => line.warehouse?.warehouseId ?? null)).size > 1;

  useEffect(() => {
    if (focusKey === null) return;
    tableRef.current
      ?.querySelector("tr[data-current='true'], tr[data-warned='true']")
      ?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  }, [focusKey]);

  const placeCell = (line: ShipmentRequestLine) => {
    if (!inTerminalScope(line)) {
      return (
        <span className="picking-tally__elsewhere">
          {isInManagedWarehouse(line, managed) || line.outOfScopeReason === 'OTHER_WAREHOUSE'
            ? (line.warehouse?.warehouseName ?? tw.unassigned)
            : warehouseTagOf(line, tw)}
        </span>
      );
    }
    if (line.warehouse === null || line.warehouse === undefined) {
      return <small className="picking-tally__place-note">{tw.unassigned}</small>;
    }

    return (
      <>
        <PlaceText places={placesOf(line)} />
        {isSeveralWarehouses && hasRemaining(line) ? (
          <small className="picking-tally__warehouse">{line.warehouse.warehouseName}</small>
        ) : null}
      </>
    );
  };

  return (
    <section className="picking-tally" aria-label={t.title}>
      <h2 className="picking-tally__title">
        <span>{t.title}</span>
        <span className="picking-tally__progress">{t.progress(doneCount, mine.length)}</span>
        <IconButton
          icon="qr_code_2"
          size="md"
          className="picking-tally__qr"
          aria-label={messages.productPicking.request.showCode}
          onClick={onShowCode}
        />
      </h2>
      <div
        className="list-box picking-tally__box"
        ref={fillAboveBar ? fillAboveBarRef : fillHeightRef}
      >
        <table ref={tableRef} className="picking-tally__table">
          <thead>
            <tr>
              <th scope="col">{t.columns.place}</th>
              <th scope="col">{t.columns.item}</th>
              <th scope="col" className="picking-tally__num">
                {t.columns.qty}
              </th>
              <th scope="col" className="picking-tally__done">
                {t.columns.done}
              </th>
            </tr>
          </thead>
          <tbody>
            {lines.map((line) => {
              const item = itemOf(line);
              const tiles = lineTiles(line);
              const isMine = inTerminalScope(line);
              const isDone = !hasRemaining(line);
              const rejected = activeLots(line).filter(
                (lot) => lot.oqcLotStatus === 'REJECTED',
              ).length;
              const itemText = (
                <>
                  <span className="picking-tally__code">
                    <FitName text={item.itemCode} min={11} lines={1} />
                    {rejected === 0 ? null : (
                      <span className="picking-tally__rejected">{t.rejected(rejected)}</span>
                    )}
                  </span>
                  <FitName
                    className="picking-tally__name"
                    text={item.itemName}
                    min={10}
                    lines={1}
                    plain
                  />
                </>
              );

              return (
                <tr
                  key={line.shipmentRequestLineId}
                  data-current={line.shipmentRequestLineId === currentLineId}
                  data-warned={line.shipmentRequestLineId === warnedLineId}
                  data-reached={isDone}
                  data-out-of-scope={!isMine}
                >
                  <td className="picking-tally__place">{placeCell(line)}</td>
                  <td className="picking-tally__item">
                    {isMine ? (
                      <button
                        type="button"
                        className="picking-tally__open"
                        aria-label={t.open(item.itemCode, item.itemName)}
                        onClick={() => {
                          onOpen(line.shipmentRequestLineId);
                        }}
                      >
                        {itemText}
                      </button>
                    ) : (
                      itemText
                    )}
                  </td>
                  <td className="picking-tally__num">
                    <ProgressText
                      progress={{
                        done: String(tiles.picked),
                        total: String(tiles.target),
                        unitName: uomOf(line.uomId),
                      }}
                    />
                  </td>
                  <td className="picking-tally__done">
                    {isDone ? <Icon name="check" size={20} label={t.columns.done} /> : null}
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
