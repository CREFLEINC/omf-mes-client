import { messages } from '@omf-mes/i18n';
import { Fragment, useState, type Ref } from 'react';

import { Dialog, Icon } from '@crefle/web-ui';
import { FitName } from '../../patterns/fit-name';
import { type Progress } from '../../patterns/package-qty';
import { ProgressText } from '../../patterns/work-card';
import type { ItemRow } from './item-rows';
import { NOT_SET } from './order-groups';
import type { PickTarget } from './picking';
import '../../patterns/list-box.css';

const t = messages.materialPicking;
export const MAX_PLACE_LINES = 2;

interface RowLot {
  key: string;
  lotNo: string;
  qty: string;
}

interface ItemTableProps {
  boxRef: Ref<HTMLDivElement>;
  rows: readonly ItemRow[];
  destination: string | null;
  currentLineId: number | null;
  focusKey: string | null;
  busy: boolean;
  cancelLocked: boolean;
  lotsOf: (row: ItemRow) => readonly RowLot[];
  progressOf: (row: ItemRow) => Progress;
  issuedOf: (row: ItemRow) => string | null;
  labelOf: (line: PickTarget) => string;
  placeOf: (row: ItemRow, locationId: number) => string;
  onChoose: (line: PickTarget) => void;
  onCancel: (row: ItemRow) => void;
}

export const ItemTable = ({
  boxRef,
  rows,
  destination,
  currentLineId,
  focusKey,
  busy,
  cancelLocked,
  lotsOf,
  progressOf,
  issuedOf,
  labelOf,
  placeOf,
  onChoose,
  onCancel,
}: ItemTableProps) => {
  const [openedKey, setOpenedKey] = useState<string | null>(null);
  const openedRow = rows.find((row) => row.key === openedKey);
  const openedLots = openedRow === undefined ? [] : lotsOf(openedRow);
  const done = rows.filter((row) => row.state === 'done').length;
  const hasCancel = rows.some((row) => lotsOf(row).length > 0);
  const held = rows.filter((row) => row.state === 'held').length;

  return (
    <>
      <p className="pick-table__title">
        <strong>
          {destination === null || destination === NOT_SET
            ? null
            : t.lines.destination(destination)}
        </strong>
        {held === 0 ? null : <span>{t.lines.heldCount(String(held))}</span>}
        <span>{t.lines.progress(done, rows.length)}</span>
      </p>
      <div className="list-box pick-table__box--fill" ref={boxRef}>
        <table className="pick-table pick-table--items" data-cancel={hasCancel}>
          <thead>
            <tr>
              <th scope="col">{t.lines.columns.place}</th>
              <th scope="col">{t.lines.columns.item}</th>
              <th scope="col" className="pick-table__num">
                {t.lines.columns.left}
              </th>
              <th scope="col" aria-label={t.unpick.column} />
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const { target } = row;
              const choosable = row.state !== 'done' && !busy;
              const current = row.lines.some((line) => line.pickingLineId === currentLineId);
              const crowded = row.locationIds.length > MAX_PLACE_LINES;
              const shownPlaces = row.locationIds.slice(0, crowded ? 1 : MAX_PLACE_LINES);
              const lots = lotsOf(row);
              const issued = issuedOf(row);
              const press = () => {
                if (choosable) onChoose(target);
                else if (lots.length > 0) setOpenedKey(row.key);
              };

              return (
                <Fragment key={row.key}>
                  <tr
                    data-done={row.state === 'done'}
                    data-held={row.state === 'held'}
                    data-current={row.key === focusKey}
                    data-picking={row.picked > 0 && row.state !== 'done'}
                    data-choosable={choosable || lots.length > 0}
                    onClick={press}
                  >
                    <td className="pick-table__place">
                      {shownPlaces.length === 0 ? null : (
                        <span className="pick-table__at-name">
                          {shownPlaces.map((locationId) => (
                            <FitName
                              key={locationId}
                              text={placeOf(row, locationId)}
                              min={11}
                              lines={1}
                            />
                          ))}
                          {crowded ? (
                            <small>{t.lines.morePlaces(row.locationIds.length - 1)}</small>
                          ) : null}
                        </span>
                      )}
                    </td>
                    <td className="pick-table__item">
                      <button
                        type="button"
                        className="pick-table__open"
                        aria-label={t.lines.open(labelOf(target))}
                        aria-pressed={current}
                        disabled={!choosable && lots.length === 0}
                        onClick={(event) => {
                          event.stopPropagation();
                          press();
                        }}
                      >
                        <FitName
                          className="pick-table__code"
                          text={target.itemCode ?? ''}
                          min={12}
                          lines={1}
                          whole
                        />
                        <FitName
                          className="pick-table__name"
                          text={target.itemName ?? ''}
                          min={10}
                          lines={1}
                          plain
                        />
                      </button>
                    </td>
                    <td className="pick-table__num">
                      {row.state === 'held' ? (
                        <b>{t.lines.held}</b>
                      ) : (
                        <ProgressText progress={progressOf(row)} />
                      )}
                      {lots.length === 0 ? null : (
                        <button
                          type="button"
                          className="pick-table__lots"
                          aria-haspopup="dialog"
                          onClick={(event) => {
                            event.stopPropagation();
                            setOpenedKey(row.key);
                          }}
                        >
                          {t.lines.lots(lots.length)}
                        </button>
                      )}
                    </td>
                    <td className="pick-table__cancel">
                      {lots.length > 0 ? (
                        <button
                          type="button"
                          aria-label={t.unpick.open(labelOf(target))}
                          disabled={cancelLocked}
                          onClick={(event) => {
                            event.stopPropagation();
                            onCancel(row);
                          }}
                        >
                          <Icon name="close" size={18} />
                        </button>
                      ) : null}
                    </td>
                  </tr>
                  {issued === null ? null : (
                    <tr className="pick-table__issued-row">
                      <td colSpan={4}>
                        <span>{t.lines.issued}</span>
                        <strong>{issued}</strong>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      <Dialog
        open={openedLots.length > 0}
        onClose={() => {
          setOpenedKey(null);
        }}
        title={`${openedRow?.target.itemCode ?? ''} ${t.lines.lots(openedLots.length)}`}
        size="sm"
        className="lot-sheet"
      >
        <ul className="lot-sheet__list">
          {openedLots.map((lot) => (
            <li key={lot.key}>
              <span data-full-lot={lot.lotNo}>{lot.lotNo}</span>
              <strong>{lot.qty}</strong>
            </li>
          ))}
        </ul>
      </Dialog>
    </>
  );
};
