import { messages } from '@omf-mes/i18n';
import type { Ref } from 'react';

import { Icon } from '@crefle/web-ui';
import { formatPackQty, type PackageUnit } from '../../patterns/package-qty';
import { itemAmountsOf, itemUnitOf, type ItemRow } from './item-rows';
import type { PickTarget } from './picking';
import '../../patterns/list-box.css';

const t = messages.materialPicking;
export const MAX_PLACE_LINES = 2;

interface ItemTableProps {
  boxRef: Ref<HTMLDivElement>;
  rows: readonly ItemRow[];
  currentLineId: number | null;
  busy: boolean;
  cancelLocked: boolean;
  cancellable: (row: ItemRow) => boolean;
  packages: ReadonlyMap<number, PackageUnit | null>;
  labelOf: (line: PickTarget) => string;
  uomOf: (line: PickTarget) => string;
  placeOf: (row: ItemRow, locationId: number) => string;
  onChoose: (line: PickTarget) => void;
  onCancel: (row: ItemRow) => void;
}

export const ItemTable = ({
  boxRef,
  rows,
  currentLineId,
  busy,
  cancelLocked,
  cancellable,
  packages,
  labelOf,
  uomOf,
  placeOf,
  onChoose,
  onCancel,
}: ItemTableProps) => {
  const done = rows.filter((row) => row.state === 'done').length;
  const held = rows.filter((row) => row.state === 'held').length;

  return (
    <div className="list-box pick-table__box--fill" ref={boxRef}>
      <table className="pick-table pick-table--items">
        <colgroup>
          <col />
          <col className="pick-table__col-place" />
          <col className="pick-table__col-left" />
          <col className="pick-table__col-cancel" />
        </colgroup>
        <thead>
          <tr>
            <th scope="col">
              {t.lines.columns.item}
              <span className="picking-out__count">{t.lines.progress(done, rows.length)}</span>
              {held === 0 ? null : (
                <span className="picking-out__count">{t.lines.heldCount(String(held))}</span>
              )}
            </th>
            <th scope="col">{t.lines.columns.place}</th>
            <th scope="col" className="pick-table__num">
              {t.lines.columns.left}
            </th>
            <th scope="col" aria-label={t.unpick.column} />
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const { target } = row;
            const unit = itemUnitOf(row, packages);
            const amounts = itemAmountsOf(row, unit);
            const choosable = row.state !== 'done' && !busy;
            const current = row.lines.some((line) => line.pickingLineId === currentLineId);
            const allPlaces = row.locationIds.map((id) => placeOf(row, id));
            const placeLimit = row.noStock > 0 ? 1 : MAX_PLACE_LINES;
            const places = allPlaces.length > placeLimit ? allPlaces.slice(0, 1) : allPlaces;
            const hiddenPlaces = allPlaces.length - places.length;

            return (
              <tr
                key={row.key}
                data-done={row.state === 'done'}
                data-held={row.state === 'held'}
                data-current={current}
                data-choosable={choosable}
                onClick={() => {
                  if (choosable) onChoose(target);
                }}
              >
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
                <td className="pick-table__place">
                  {places.map((place, index) => (
                    <span key={index}>{place}</span>
                  ))}
                  {hiddenPlaces > 0 ? <small>{t.lines.morePlaces(hiddenPlaces)}</small> : null}
                  {row.noStock > 0 ? (
                    <small className="pick-table__no-stock">
                      {t.lines.noStock(formatPackQty(row.noStock))}
                    </small>
                  ) : null}
                </td>
                <td className="pick-table__num">
                  <span className="pick-table__left">
                    {row.state === 'done' ? (
                      t.lines.doneShort
                    ) : (
                      <>
                        <strong>{formatPackQty(amounts.remaining)}</strong>
                        <small>{unit === null ? uomOf(target) : unit.unitName}</small>
                      </>
                    )}
                  </span>
                  <span className="pick-table__progress">
                    {row.state === 'held' ? (
                      <b>{t.lines.held}</b>
                    ) : (
                      t.lines.progressOf(
                        formatPackQty(amounts.picked),
                        formatPackQty(amounts.planned),
                      )
                    )}
                  </span>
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
  );
};
