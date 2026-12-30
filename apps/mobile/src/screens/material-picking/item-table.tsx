import { messages } from '@omf-mes/i18n';
import { Fragment, useEffect, useRef, useState, type ReactNode, type Ref } from 'react';

import { Dialog, Icon } from '@crefle/web-ui';
import { scrollerOf } from '../../patterns/fill-height';
import { FitName } from '../../patterns/fit-name';
import { type Progress } from '../../patterns/package-qty';
import { ProgressText } from '../../patterns/work-card';
import type { ItemRow } from './item-rows';
import { NOT_SET } from './order-groups';
import type { PickTarget } from './picking';
import '../../patterns/item-sheet.css';
import '../../patterns/list-box.css';

const t = messages.materialPicking;
export const MAX_PLACE_LINES = 2;

const GROUP_SIZE = 20;
const ROW_HEIGHT = 46;
const NEAR_MARGIN = '600px 0px';

const RowGroup = ({
  size,
  pinned,
  first,
  children,
}: {
  size: number;
  pinned: boolean;
  first: boolean;
  children: () => ReactNode;
}) => {
  const [near, setNear] = useState(first || typeof IntersectionObserver === 'undefined');
  const body = useRef<HTMLTableSectionElement>(null);
  const height = useRef(size * ROW_HEIGHT);

  useEffect(() => {
    const group = body.current;
    if (group === null || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries.at(-1);
        if (entry === undefined) return;
        height.current = entry.boundingClientRect.height;
        setNear(entry.isIntersecting);
      },
      { root: scrollerOf(group), rootMargin: NEAR_MARGIN },
    );
    observer.observe(group);

    return () => {
      observer.disconnect();
    };
  }, []);

  return (
    <tbody ref={body}>
      {near || pinned ? (
        children()
      ) : (
        <tr aria-hidden="true">
          <td colSpan={4} style={{ height: height.current }} />
        </tr>
      )}
    </tbody>
  );
};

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
  const groups = Array.from({ length: Math.ceil(rows.length / GROUP_SIZE) }, (_, index) =>
    rows.slice(index * GROUP_SIZE, (index + 1) * GROUP_SIZE),
  );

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
          {groups.map((group, index) => (
            <RowGroup
              key={index}
              size={group.length}
              first={index === 0}
              pinned={group.some((row) => row.key === focusKey)}
            >
              {() =>
                group.map((row) => {
                  const { target } = row;
                  const choosable = row.state !== 'done' && !busy;
                  const current = row.lines.some((line) => line.pickingLineId === currentLineId);
                  const crowded = row.locationIds.length > MAX_PLACE_LINES;
                  const shownPlaces = row.locationIds.slice(0, crowded ? 1 : MAX_PLACE_LINES);
                  const lots = lotsOf(row);
                  const issued = issuedOf(row);
                  const press = () => {
                    if (choosable) onChoose(target);
                    if (lots.length > 0) setOpenedKey(row.key);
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
                            aria-haspopup={lots.length === 0 ? undefined : 'dialog'}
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
                        <tr className="pick-table__issued-row" data-done={row.state === 'done'}>
                          <td colSpan={4}>
                            <span>{t.lines.issued}</span>
                            <strong>{issued}</strong>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })
              }
            </RowGroup>
          ))}
        </table>
      </div>
      <Dialog
        open={openedLots.length > 0}
        onClose={() => {
          setOpenedKey(null);
        }}
        title={`${openedRow?.target.itemCode ?? ''} ${t.lines.lots(openedLots.length)}`}
        size="sm"
        className="item-sheet lot-sheet"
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
