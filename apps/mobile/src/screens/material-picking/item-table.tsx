import { messages } from '@omf-mes/i18n';
import type { Ref } from 'react';

import { Icon } from '@crefle/web-ui';
import { FitName } from '../../patterns/fit-name';
import { formatPackQty, type Progress } from '../../patterns/package-qty';
import { ProgressText } from '../../patterns/work-card';
import type { ItemRow } from './item-rows';
import { NOT_SET } from './order-groups';
import type { PickTarget } from './picking';
import '../../patterns/list-box.css';

const t = messages.materialPicking;
export const MAX_PLACE_LINES = 1;

interface ItemTableProps {
  boxRef: Ref<HTMLDivElement>;
  rows: readonly ItemRow[];
  destination: string | null;
  currentLineId: number | null;
  focusKey: string | null;
  busy: boolean;
  cancelLocked: boolean;
  cancellable: (row: ItemRow) => boolean;
  progressOf: (row: ItemRow) => Progress;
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
  cancellable,
  progressOf,
  labelOf,
  placeOf,
  onChoose,
  onCancel,
}: ItemTableProps) => {
  const done = rows.filter((row) => row.state === 'done').length;
  const held = rows.filter((row) => row.state === 'held').length;

  return (
    <>
      <p className="pick-table__title">
        <strong>{destination === NOT_SET ? null : destination}</strong>
        {held === 0 ? null : <span>{t.lines.heldCount(String(held))}</span>}
        <span>{t.lines.progress(done, rows.length)}</span>
      </p>
      <div className="list-box pick-table__box--fill" ref={boxRef}>
        <table className="pick-table pick-table--items">
          <colgroup>
            <col className="pick-table__col-place" />
            <col />
            <col className="pick-table__col-left" />
            <col className="pick-table__col-cancel" />
          </colgroup>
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

              return (
                <tr
                  key={row.key}
                  data-done={row.state === 'done'}
                  data-held={row.state === 'held'}
                  data-current={row.key === focusKey}
                  data-choosable={choosable}
                  onClick={() => {
                    if (choosable) onChoose(target);
                  }}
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
                    {row.noStock > 0 ? (
                      <small className="pick-table__no-stock">
                        {t.lines.noStock(formatPackQty(row.noStock))}
                      </small>
                    ) : null}
                  </td>
                  <td className="pick-table__item">
                    <button
                      type="button"
                      className="pick-table__open"
                      aria-label={t.lines.open(labelOf(target))}
                      aria-pressed={current}
                      disabled={!choosable}
                      onClick={(event) => {
                        event.stopPropagation();
                        onChoose(target);
                      }}
                    >
                      <span className="pick-table__code">{target.itemCode ?? ''}</span>
                      <span className="pick-table__name">{target.itemName ?? ''}</span>
                    </button>
                  </td>
                  <td className="pick-table__num">
                    {row.state === 'held' ? (
                      <b>{t.lines.held}</b>
                    ) : (
                      <ProgressText progress={progressOf(row)} />
                    )}
                  </td>
                  <td className="pick-table__cancel">
                    {cancellable(row) ? (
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
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
};
