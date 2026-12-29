import { useId, useState } from 'react';
import { IconButton, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { formatQty } from './process-model';
import { availableFromTag, changeoverTag } from './distribution-summary';
import { CutHint } from '../../../patterns/cut-hint';
import { formatShortDate } from '../../../patterns/date-display';
import { MoreMenu } from '../../../patterns/popover-button';
import type { CellChangeover, DistributionCell } from './segmented-distribution-model';

const addDays = (date: string, days: number) => {
  const next = new Date(`${date}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + days);
  return next.toISOString().slice(0, 10);
};

const DAYS_PER_PAGE = 7;

const t = messages.erpWoDistribution.calendar;

export const cellKey = (date: string, lineId: string, shiftId: string) =>
  `${date}|${lineId}|${shiftId}`;

export interface CalendarShiftRow {
  shiftId: string;
  label: string;
  time?: string;
}
export interface CalendarLine {
  lineId: string;
  lineName: string;
  shifts: readonly CalendarShiftRow[];
}
export interface CalendarEntry {
  key: string;
  qty: string;
  unit: string;
  editable: boolean;
  capacity?: number;
  changeover?: CellChangeover;
  busyUntil?: number;
  ownerLabel?: string;
}

const dayOfWeek = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();
const weekday = (date: string) =>
  messages.erpWorkOrderFlow.process.calendar.weekdays[dayOfWeek(date)] ?? '';
const quantityText = (quantity: number, unit: string) => `${formatQty(quantity)} ${unit}`.trim();
const number = (value: string) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

export const DistributionCalendar = ({
  dates,
  lines,
  cells,
  entries,
  restDates,
  unit,
  unitLabelOf,
  disabled,
  onChange,
  onToggleRest,
}: {
  dates: readonly string[];
  lines: readonly CalendarLine[];
  cells: ReadonlyMap<string, DistributionCell>;
  entries: ReadonlyMap<string, readonly CalendarEntry[]>;
  restDates: ReadonlySet<string>;
  unit: string;
  unitLabelOf?: ((uomId: number) => string) | undefined;
  disabled: boolean;
  onChange: (entryKey: string, value: string) => void;
  onToggleRest: (date: string) => void;
}) => {
  const shiftHours = [
    ...new Map(
      lines.flatMap((line) => line.shifts).map((shift) => [shift.shiftId, shift] as const),
    ).values(),
  ]
    .filter((shift) => shift.time)
    .map((shift) => `${shift.label} ${shift.time}`)
    .join(', ');
  const placedAt = (date: string, lineId: string, shiftId: string) =>
    (entries.get(cellKey(date, lineId, shiftId)) ?? []).reduce(
      (sum, entry) => sum + number(entry.qty),
      0,
    );
  const pages = Math.max(1, Math.ceil(dates.length / DAYS_PER_PAGE));
  const [page, setPage] = useState(0);
  const current = Math.min(page, pages - 1);
  const visible = dates.slice(current * DAYS_PER_PAGE, (current + 1) * DAYS_PER_PAGE);
  const filler = visible.length
    ? Array.from({ length: DAYS_PER_PAGE - visible.length }, (_, index) =>
        addDays(visible.at(-1)!, index + 1),
      )
    : [];
  const fillerDates = new Set(filler);
  const shown = [...visible, ...filler];
  const navId = useId();
  const hasValues = (range: readonly string[]) =>
    range.some((date) =>
      lines.some((line) =>
        line.shifts.some((shift) => placedAt(date, line.lineId, shift.shiftId) > 0),
      ),
    );
  const moreBefore = hasValues(dates.slice(0, current * DAYS_PER_PAGE));
  const moreAfter = hasValues(dates.slice((current + 1) * DAYS_PER_PAGE));
  const dayTotal = (date: string) =>
    lines.reduce(
      (sum, line) =>
        sum +
        line.shifts.reduce((inner, shift) => inner + placedAt(date, line.lineId, shift.shiftId), 0),
      0,
    );
  return (
    <section className="dist-calendar" aria-label={t.preview}>
      <div className="dist-calendar-head">
        <h3 className="section-title">{t.preview}</h3>
        {shiftHours && <span className="dist-calendar-shifts">{shiftHours}</span>}
        {visible.length > 0 && (
          <div className="dist-calendar-nav">
            <IconButton
              icon="chevron_left"
              size="sm"
              aria-label={t.prevWeek}
              aria-describedby={moreBefore ? `${navId}-before` : undefined}
              data-has-values={moreBefore || undefined}
              disabled={current === 0}
              onClick={() => setPage(current - 1)}
            />
            {moreBefore && (
              <span id={`${navId}-before`} className="visually-hidden">
                {t.moreBefore}
              </span>
            )}
            <span>
              {formatShortDate(visible[0]!)} ~ {formatShortDate(visible.at(-1)!)}
            </span>
            <IconButton
              icon="chevron_right"
              size="sm"
              aria-label={t.nextWeek}
              aria-describedby={moreAfter ? `${navId}-after` : undefined}
              data-has-values={moreAfter || undefined}
              disabled={current >= pages - 1}
              onClick={() => setPage(current + 1)}
            />
            {moreAfter && (
              <span id={`${navId}-after`} className="visually-hidden">
                {t.moreAfter}
              </span>
            )}
          </div>
        )}
      </div>
      <div className="dist-calendar-frame">
        <table className="dist-calendar-table">
          <caption className="visually-hidden">{t.caption}</caption>
          <colgroup>
            <col className="dist-calendar-line-col" />
            <col className="dist-calendar-label-col" />
            {shown.map((date) => (
              <col key={date} />
            ))}
          </colgroup>
          <thead>
            <tr>
              <th scope="col">{t.line}</th>
              <th scope="col">{t.shift}</th>
              {shown.map((date) => (
                <th
                  key={date}
                  scope="col"
                  className={
                    fillerDates.has(date)
                      ? 'is-outside'
                      : restDates.has(date) || dayOfWeek(date) === 0
                        ? 'is-rest'
                        : undefined
                  }
                >
                  <span className="dist-calendar-day">
                    <time dateTime={date}>
                      {formatShortDate(date)} {weekday(date)}
                    </time>
                    {!fillerDates.has(date) && !disabled && (
                      <MoreMenu className="dist-day-menu" label={t.dayMenu(date)}>
                        {(close) => (
                          <button
                            type="button"
                            onClick={() => {
                              onToggleRest(date);
                              close();
                            }}
                          >
                            {restDates.has(date) ? t.holidayUnset : t.holidaySet}
                          </button>
                        )}
                      </MoreMenu>
                    )}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          {lines.map((line) => {
            const mergedHolidays = new Set(
              shown.filter(
                (date) =>
                  line.shifts.length > 1 &&
                  line.shifts.every((shift) => {
                    const key = cellKey(date, line.lineId, shift.shiftId);
                    const cell = cells.get(key);
                    return (
                      cell !== undefined &&
                      cell.holiday &&
                      cell.others.length === 0 &&
                      entries.get(key) === undefined
                    );
                  }),
              ),
            );
            return (
              <tbody key={line.lineId} aria-label={line.lineName}>
                {line.shifts.map((shift, index) => (
                  <tr key={shift.shiftId}>
                    {index === 0 && (
                      <th
                        scope="rowgroup"
                        rowSpan={line.shifts.length}
                        className="dist-calendar-line"
                      >
                        {line.lineName}
                      </th>
                    )}
                    <th scope="row">
                      <span>{shift.label}</span>
                    </th>
                    {shown.map((date) => {
                      if (mergedHolidays.has(date))
                        return index === 0 ? (
                          <td
                            key={date}
                            rowSpan={line.shifts.length}
                            className="is-holiday"
                            aria-label={t.holidayCell(`${date} ${line.lineName}`)}
                          >
                            <span className="dist-cell-holiday">{t.holiday}</span>
                          </td>
                        ) : null;
                      const key = cellKey(date, line.lineId, shift.shiftId);
                      const cell = cells.get(key);
                      const cellEntries = entries.get(key) ?? [];
                      const where = `${date} ${line.lineName} ${shift.label}`;
                      if (cell === undefined) return <td key={date} className="is-outside" />;
                      const otherPlans = cell.others.map((plan, planIndex) => {
                        const quantity = quantityText(
                          plan.quantity,
                          plan.uomId === undefined ? '' : (unitLabelOf?.(plan.uomId) ?? ''),
                        );
                        return (
                          <div
                            key={plan.planId ?? `new-${planIndex}`}
                            className="dist-cell-other"
                            aria-label={t.takenCell(
                              where,
                              [plan.itemCode, plan.by, quantity].filter(Boolean).join(' '),
                            )}
                          >
                            <span className="dist-cell-taken-item">
                              <span>{plan.itemCode ?? plan.by}</span>
                            </span>
                            <span className="dist-cell-taken-qty">{quantity}</span>
                          </div>
                        );
                      });
                      if (cellEntries.length === 0)
                        return cell.holiday ? (
                          <td
                            key={date}
                            className="is-holiday"
                            aria-label={cell.others.length === 0 ? t.holidayCell(where) : undefined}
                          >
                            {otherPlans}
                            <span className="dist-cell-holiday">{t.holiday}</span>
                          </td>
                        ) : (
                          <td key={date} className="is-empty">
                            {otherPlans}
                            {cell.capacity !== undefined && (
                              <div className="dist-cell-qty">
                                <span className="dist-cell-capacity">
                                  / {quantityText(cell.capacity, unit)}
                                </span>
                              </div>
                            )}
                          </td>
                        );
                      const filled = cellEntries.some((entry) => number(entry.qty) > 0);
                      const isOver = (entry: CalendarEntry) =>
                        entry.capacity !== undefined && number(entry.qty) > entry.capacity;
                      return (
                        <td
                          key={date}
                          className={`${filled ? 'is-filled' : 'is-empty'}${cellEntries.some(isOver) ? ' is-over' : ''}`}
                        >
                          {otherPlans}
                          {cellEntries.map((entry) => {
                            const placed = number(entry.qty);
                            const { capacity } = entry;
                            const available =
                              entry.busyUntil === undefined
                                ? null
                                : availableFromTag(entry.busyUntil);
                            const ratio =
                              capacity === undefined || capacity <= 0
                                ? placed > 0
                                  ? 100
                                  : 0
                                : Math.min(100, (placed / capacity) * 100);
                            const label = t.qtyCell(
                              entry.ownerLabel && cellEntries.length > 1
                                ? `${where} ${entry.ownerLabel}`
                                : where,
                            );
                            return (
                              <div key={entry.key} className="dist-cell-entry">
                                <div className="dist-cell-qty">
                                  {entry.editable ? (
                                    <TextField
                                      size="sm"
                                      inputMode="decimal"
                                      placeholder="0"
                                      aria-label={label}
                                      value={entry.qty}
                                      disabled={disabled}
                                      onChange={(event) => onChange(entry.key, event.target.value)}
                                    />
                                  ) : (
                                    <strong aria-label={label}>
                                      {capacity === undefined
                                        ? quantityText(placed, entry.unit)
                                        : formatQty(placed)}
                                    </strong>
                                  )}
                                  {(capacity !== undefined || entry.editable) && (
                                    <span className="dist-cell-capacity">
                                      {capacity === undefined
                                        ? entry.unit
                                        : `/ ${quantityText(capacity, entry.unit)}`}
                                    </span>
                                  )}
                                </div>
                                <div className="dist-cell-bar" aria-hidden="true">
                                  <span style={{ width: `${ratio}%` }} />
                                </div>
                                {available && (
                                  <CutHint className="dist-cell-tag" text={available.hint} always>
                                    {available.label}
                                  </CutHint>
                                )}
                                {entry.changeover && (
                                  <span className="dist-cell-tag">
                                    {changeoverTag(entry.changeover)}
                                  </span>
                                )}
                                {entry.ownerLabel && (
                                  <span className="dist-cell-owner">{entry.ownerLabel}</span>
                                )}
                              </div>
                            );
                          })}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            );
          })}
          <tfoot>
            <tr>
              <th scope="row" colSpan={2}>
                {t.dayTotal}
              </th>
              {shown.map((date) =>
                fillerDates.has(date) ? (
                  <td key={date} className="is-outside" />
                ) : (
                  <td key={date}>
                    <span className="dist-calendar-total">
                      {formatQty(dayTotal(date))} {unit}
                    </span>
                  </td>
                ),
              )}
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
};
