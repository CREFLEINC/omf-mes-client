import type { PickingZoneSelection } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { Icon } from '@crefle/web-ui';
import { LoadingRows } from '../../patterns/list-loading';
import { useEffect, useRef, useState, type PointerEvent, type ReactNode, type Ref } from 'react';

import { scrollerOf } from '../../patterns/fill-height';
import { Button } from '../../patterns/button';
import { EmptyList } from '../../patterns/empty-list';
import { FitName } from '../../patterns/fit-name';
import { ItemFilterButton, ItemSearch } from '../../patterns/item-filter';
import { type Progress } from '../../patterns/package-qty';
import { ProgressText } from '../../patterns/work-card';
import { isOutOfStockRow, type ItemRow } from './item-rows';
import type { PickingOrder, PickTarget } from './picking';
import { RequestInfo } from './request-info';
import { thisTerminalId, zonesOfOthers } from './shared-zones';
import { FinishedZones, ZonePicker } from './zone-picker';
import { isInZones, zonesToHelpOf, type Zone } from './zones';
import '../../patterns/list-box.css';

const t = messages.materialPicking;
export const MAX_PLACE_LINES = 2;

const HOLD_MS = 500;
const HOLD_MOVE_PX = 10;
export const GROUP_SIZE = 20;
const ROW_HEIGHT = 46;
const NEAR_MARGIN = '600px 0px';

export const RowGroup = ({
  size,
  pinned,
  first,
  columns,
  children,
}: {
  size: number;
  pinned: boolean;
  first: boolean;
  columns: number;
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
          <td colSpan={columns} style={{ height: height.current }} />
        </tr>
      )}
    </tbody>
  );
};

const useHold = (onHold: (row: ItemRow) => void) => {
  const latest = useRef(onHold);
  latest.current = onHold;
  const press = useRef<{ timer: number; x: number; y: number } | null>(null);
  const held = useRef(false);

  const release = () => {
    window.clearTimeout(press.current?.timer);
    press.current = null;
  };

  useEffect(() => release, []);

  return (row: ItemRow) => ({
    onPointerDown: ({ button, isPrimary, clientX, clientY }: PointerEvent) => {
      release();
      held.current = false;
      if (button !== 0 || !isPrimary) return;
      press.current = {
        x: clientX,
        y: clientY,
        timer: window.setTimeout(() => {
          press.current = null;
          held.current = true;
          latest.current(row);
        }, HOLD_MS),
      };
    },
    onPointerMove: ({ clientX, clientY }: PointerEvent) => {
      if (press.current === null) return;
      const { x, y } = press.current;
      if (Math.hypot(clientX - x, clientY - y) > HOLD_MOVE_PX) release();
    },
    onPointerUp: release,
    onPointerCancel: release,
    onPointerLeave: release,
    onContextMenu: (event: { preventDefault: () => void }) => {
      event.preventDefault();
    },
    onClickCapture: (event: { stopPropagation: () => void }) => {
      if (held.current) event.stopPropagation();
      held.current = false;
    },
  });
};

interface ItemTableProps {
  boxRef: Ref<HTMLDivElement>;
  loading?: boolean;
  rows: readonly ItemRow[];
  order: PickingOrder | null;
  onInfoClosed: () => void;
  currentLineId: number | null;
  focusKey: string | null;
  initialTerm: string | null;
  busy: boolean;
  cancelLocked: boolean;
  zones: readonly Zone[];
  myZones: ReadonlySet<string>;
  zoneSelections: readonly PickingZoneSelection[];
  onZones: (zones: ReadonlySet<string>) => void;
  canCancel: (row: ItemRow) => boolean;
  progressOf: (row: ItemRow) => Progress;
  labelOf: (line: PickTarget) => string;
  placeOf: (row: ItemRow, locationId: number) => string;
  onChoose: (line: PickTarget) => void;
  onCancel: (row: ItemRow) => void;
  onScan: (code: string) => void;
}

export const ItemTable = ({
  boxRef,
  loading = false,
  rows,
  order,
  onInfoClosed,
  currentLineId,
  focusKey,
  initialTerm,
  busy,
  cancelLocked,
  zones,
  myZones,
  zoneSelections,
  onZones,
  canCancel,
  progressOf,
  labelOf,
  placeOf,
  onChoose,
  onCancel,
  onScan,
}: ItemTableProps) => {
  const hold = useHold((row) => {
    if (!cancelLocked && canCancel(row)) onCancel(row);
  });
  const [term, setTerm] = useState<string | null>(initialTerm);
  const [doneOnly, setDoneOnly] = useState(false);
  const [noStockOpen, setNoStockOpen] = useState(true);
  const table = useRef<HTMLTableElement>(null);
  const needles = (term ?? '')
    .toLowerCase()
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part !== '');
  const isCurrent = (row: ItemRow) =>
    row.lines.some((line) => line.pickingLineId === currentLineId);
  const matches = (row: ItemRow) =>
    [
      row.target.itemCode,
      row.target.itemName,
      ...row.locationIds.map((locationId) => placeOf(row, locationId)),
    ].some((value) => needles.some((needle) => (value ?? '').toLowerCase().includes(needle)));
  const leftIn = (names: ReadonlySet<string>) =>
    rows.filter((row) => row.state === 'open' && isInZones(row, names, placeOf)).length;
  const zoneRows =
    needles.length > 0
      ? rows
      : rows.filter((row) => isCurrent(row) || isInZones(row, myZones, placeOf));
  const listed = doneOnly ? zoneRows.filter((row) => row.state === 'done') : zoneRows;
  const zoneFinished =
    myZones.size > 0 &&
    needles.length === 0 &&
    !doneOnly &&
    leftIn(myZones) === 0 &&
    !rows.some((row) => isCurrent(row) && row.state === 'open') &&
    zones.some((zone) => zone.left > 0);
  const isFoldable = (row: ItemRow) =>
    isOutOfStockRow(row) &&
    row.picked === 0 &&
    row.shortage === 0 &&
    !isCurrent(row) &&
    row.key !== focusKey;
  const noStockCount =
    needles.length === 0 && !listed.every(isFoldable) ? listed.filter(isFoldable).length : 0;
  const folds = noStockCount > 0 && !noStockOpen;
  const shownRows =
    needles.length > 0
      ? listed.filter(matches)
      : folds
        ? listed.filter((row) => !isFoldable(row))
        : listed;
  const [seenLineId, setSeenLineId] = useState(currentLineId);
  if (currentLineId !== seenLineId) {
    setSeenLineId(currentLineId);
    if (currentLineId !== null && !shownRows.some(isCurrent)) {
      setTerm(null);
      setDoneOnly(false);
    }
  }
  const toTop = () => {
    const box = table.current?.parentElement;
    if (box) box.scrollTop = 0;
  };
  const search = (next: string | null) => {
    setTerm(next);
    if (next === null) setDoneOnly(false);
    toTop();
  };
  const chooseZones = (next: ReadonlySet<string>) => {
    onZones(next);
    toTop();
  };
  const done = rows.filter((row) => row.state === 'done').length;
  const held = rows.filter((row) => row.state === 'held').length;
  const groups = Array.from({ length: Math.ceil(shownRows.length / GROUP_SIZE) }, (_, index) =>
    shownRows.slice(index * GROUP_SIZE, (index + 1) * GROUP_SIZE),
  );

  return (
    <>
      {order === null ? null : (
        <RequestInfo
          order={order}
          materials={t.request.progress(rows.length, done)}
          onClosed={onInfoClosed}
        />
      )}
      <p className="pick-table__title">
        <strong>{loading ? null : t.lines.progress(done, rows.length)}</strong>
        {held === 0 ? null : <span>{t.lines.heldCount(String(held))}</span>}
        {noStockCount === 0 || zoneFinished || loading ? null : (
          <button
            type="button"
            className="pick-table__fold pick-table__fold--no-stock"
            aria-expanded={noStockOpen}
            onClick={() => {
              setNoStockOpen(!noStockOpen);
            }}
          >
            <Icon name={noStockOpen ? 'expand_less' : 'expand_more'} size={20} />
            {t.lines.noStockToggle(noStockCount, noStockOpen)}
          </button>
        )}
        <ItemFilterButton
          iconOnly
          activeLabel={term === null && myZones.size > 0 ? t.zones.active(myZones.size) : undefined}
          term={term}
          onTerm={search}
        />
      </p>
      {term === null ? null : (
        <div className="pick-table__filter filter-box">
          <ItemSearch
            term={term}
            onTerm={search}
            onScan={onScan}
            autoFocus={zones.length === 0}
            placeholder={t.lines.search}
            label={t.lines.search}
          />
          <Button
            variant="outlined"
            size="md"
            className="pick-table__done-only"
            aria-pressed={doneOnly}
            onClick={() => {
              setDoneOnly(!doneOnly);
              toTop();
            }}
          >
            {t.lines.doneOnly}
          </Button>
        </div>
      )}
      {term === null || zones.length === 0 || loading ? null : (
        <ZonePicker
          zones={zones}
          chosen={myZones}
          others={zonesOfOthers(zoneSelections)}
          leftIn={leftIn}
          onChoose={chooseZones}
        />
      )}
      {zoneFinished ? (
        <FinishedZones
          zones={zones}
          toHelp={zonesToHelpOf(zones, zoneSelections, thisTerminalId())}
          chosen={myZones}
          others={zonesOfOthers(zoneSelections)}
          leftIn={leftIn}
          onChoose={chooseZones}
        />
      ) : null}
      {shownRows.length === 0 && noStockCount === 0 && !loading && !zoneFinished ? (
        <EmptyList
          compact
          text={listed.length === 0 ? t.lines.noneDone : messages.common.itemFilter.noMatch}
        />
      ) : null}
      <div
        className="list-box pick-table__box--fill"
        ref={boxRef}
        hidden={(shownRows.length === 0 && !loading) || zoneFinished}
      >
        <table ref={table} className="pick-table pick-table--items">
          <thead>
            <tr>
              <th scope="col">{t.lines.columns.place}</th>
              <th scope="col">{t.lines.columns.item}</th>
              <th scope="col" className="pick-table__num">
                {t.lines.columns.left}
              </th>
            </tr>
          </thead>
          {loading ? <LoadingRows label={t.lines.loading} columns={3} rows={12} /> : null}
          {groups.map((group, index) => (
            <RowGroup
              key={index}
              size={group.length}
              first={index === 0}
              columns={3}
              pinned={group.some((row) => row.key === focusKey)}
            >
              {() =>
                group.map((row) => {
                  const { target } = row;
                  const choosable = row.state !== 'done' && !busy;
                  const current = isCurrent(row);
                  const crowded = row.locationIds.length > MAX_PLACE_LINES;
                  const shownPlaces = row.locationIds.slice(0, crowded ? 1 : MAX_PLACE_LINES);
                  const outOfStock = isOutOfStockRow(row);
                  const cancellable = canCancel(row);
                  const press = () => {
                    if (choosable) onChoose(target);
                  };

                  return (
                    <tr
                      key={row.key}
                      data-done={row.state === 'done'}
                      data-held={row.state === 'held'}
                      data-out-of-stock={outOfStock}
                      data-current={row.key === focusKey}
                      data-picking={row.picked > 0 && row.state !== 'done'}
                      data-choosable={choosable || cancellable}
                      onClick={press}
                      {...hold(row)}
                    >
                      <td className="pick-table__place">
                        {outOfStock ? (
                          <FitName
                            text={row.shortage > 0 ? messages.stockShortage.name : t.lines.noStock}
                            min={11}
                            lines={1}
                          />
                        ) : shownPlaces.length === 0 ? null : (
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
                          disabled={!choosable && !cancellable}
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
                    </tr>
                  );
                })
              }
            </RowGroup>
          ))}
        </table>
      </div>
    </>
  );
};
