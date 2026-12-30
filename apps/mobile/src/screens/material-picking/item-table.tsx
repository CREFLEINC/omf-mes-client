import { messages } from '@omf-mes/i18n';
import { Fragment, useState, type Ref } from 'react';

import { Icon } from '@crefle/web-ui';
import { FitName } from '../../patterns/fit-name';
import { type Progress } from '../../patterns/package-qty';
import { ProgressText } from '../../patterns/work-card';
import type { ItemRow } from './item-rows';
import { NOT_SET } from './order-groups';
import type { PickTarget } from './picking';
import '../../patterns/list-box.css';

const t = messages.materialPicking;
export const MAX_PLACE_LINES = 1;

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
              const [firstPlace] = row.locationIds;
              const hiddenPlaces = row.locationIds.length - MAX_PLACE_LINES;
              const lots = lotsOf(row);
              const opened = lots.length > 0 && row.key === openedKey;
              const issued = issuedOf(row);
              const press = () => {
                setOpenedKey(opened ? null : row.key);
                if (choosable) onChoose(target);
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
                      {firstPlace === undefined ? null : (
                        <span className="pick-table__at-name">
                          <FitName text={placeOf(row, firstPlace)} min={11} lines={1} />
                          {hiddenPlaces > 0 ? (
                            <small>{t.lines.morePlaces(hiddenPlaces)}</small>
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
                        aria-expanded={lots.length === 0 ? undefined : opened}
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
                        <span className="pick-table__lots">
                          {t.lines.lots(lots.length)}
                          <Icon name={opened ? 'expand_less' : 'expand_more'} size={14} />
                        </span>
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
                  {!opened
                    ? null
                    : lots.map((lot) => (
                        <tr key={lot.key} className="pick-table__lot-row">
                          <td colSpan={4}>
                            <span data-full-lot={lot.lotNo}>{lot.lotNo}</span>
                            <strong>{lot.qty}</strong>
                          </td>
                        </tr>
                      ))}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
};
