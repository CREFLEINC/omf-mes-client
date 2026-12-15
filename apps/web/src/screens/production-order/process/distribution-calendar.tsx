import { useId, useState } from 'react';
import { IconButton, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { formatQty } from './process-model';
import { changeoverTag } from './distribution-summary';
import { formatShortDate } from '../../../patterns/date-display';
import type { DistributionCell } from './segmented-distribution-model';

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
  editable: boolean;
  ownerLabel?: string;
}

const dayOfWeek = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();
const weekday = (date: string) =>
  messages.erpWorkOrderFlow.process.calendar.weekdays[dayOfWeek(date)] ?? '';
const number = (value: string) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

export const DistributionCalendar = ({
  dates,
  lines,
  cells,
  takenItemCodes,
  takenItemQuantities,
  entries,
  unit,
  disabled,
  onChange,
}: {
  dates: readonly string[];
  lines: readonly CalendarLine[];
  cells: ReadonlyMap<string, DistributionCell>;
  takenItemCodes?: ReadonlyMap<string, string>;
  takenItemQuantities?: ReadonlyMap<string, number>;
  entries: ReadonlyMap<string, CalendarEntry>;
  unit: string;
  disabled: boolean;
  onChange: (entryKey: string, value: string) => void;
}) => {
  const shiftHours = [
    ...new Map(
      lines.flatMap((line) => line.shifts).map((shift) => [shift.shiftId, shift] as const),
    ).values(),
  ]
    .filter((shift) => shift.time)
    .map((shift) => `${shift.label} ${shift.time}`)
    .join(', ');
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
        line.shifts.some(
          (shift) => number(entries.get(cellKey(date, line.lineId, shift.shiftId))?.qty ?? '0') > 0,
        ),
      ),
    );
  const moreBefore = hasValues(dates.slice(0, current * DAYS_PER_PAGE));
  const moreAfter = hasValues(dates.slice((current + 1) * DAYS_PER_PAGE));
  const holidayDates = new Set(
    [...cells.values()].filter((cell) => cell.holiday).map((cell) => cell.date),
  );
  const dayTotal = (date: string) =>
    lines.reduce(
      (sum, line) =>
        sum +
        line.shifts.reduce(
          (inner, shift) =>
            inner + number(entries.get(cellKey(date, line.lineId, shift.shiftId))?.qty ?? '0'),
          0,
        ),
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
                      : holidayDates.has(date) || dayOfWeek(date) === 0
                        ? 'is-rest'
                        : undefined
                  }
                >
                  <time dateTime={date}>
                    {formatShortDate(date)} {weekday(date)}
                  </time>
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
                      cell.takenBy === undefined &&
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
                      const entry = entries.get(key);
                      if (cell === undefined) return <td key={date} className="is-outside" />;
                      if (cell.takenBy !== undefined && entry === undefined) {
                        const itemCode = takenItemCodes?.get(key);
                        const takenQty = takenItemQuantities?.get(key);
                        return (
                          <td
                            key={date}
                            className="is-taken"
                            aria-label={t.takenCell(
                              `${date} ${line.lineName} ${shift.label}`,
                              [
                                itemCode,
                                cell.takenBy,
                                takenQty === undefined ? undefined : formatQty(takenQty),
                              ]
                                .filter(Boolean)
                                .join(' '),
                            )}
                          >
                            {itemCode && <span className="dist-cell-taken-item">{itemCode}</span>}
                            {takenQty !== undefined && (
                              <span className="dist-cell-taken-qty">{formatQty(takenQty)}</span>
                            )}
                          </td>
                        );
                      }
                      if (cell.holiday && entry === undefined)
                        return (
                          <td
                            key={date}
                            className="is-holiday"
                            aria-label={t.holidayCell(`${date} ${line.lineName} ${shift.label}`)}
                          >
                            <span className="dist-cell-holiday">{t.holiday}</span>
                          </td>
                        );
                      const value = entry?.qty ?? '';
                      const placed = number(value);
                      const capacity = cell.capacity;
                      const over = capacity !== undefined && placed > capacity;
                      const ratio =
                        capacity === undefined || capacity <= 0
                          ? placed > 0
                            ? 100
                            : 0
                          : Math.min(100, (placed / capacity) * 100);
                      const label = t.qtyCell(`${date} ${line.lineName} ${shift.label}`);
                      return (
                        <td
                          key={date}
                          className={`${placed > 0 ? 'is-filled' : 'is-empty'}${over ? ' is-over' : ''}`}
                        >
                          <div className="dist-cell-qty">
                            {entry?.editable ? (
                              <TextField
                                size="sm"
                                inputMode="decimal"
                                placeholder="0"
                                aria-label={label}
                                value={value}
                                disabled={disabled}
                                onChange={(event) => onChange(entry.key, event.target.value)}
                              />
                            ) : (
                              <strong aria-label={label}>{formatQty(placed)}</strong>
                            )}
                            {capacity !== undefined && (
                              <span className="dist-cell-capacity">/ {formatQty(capacity)}</span>
                            )}
                          </div>
                          <div className="dist-cell-bar" aria-hidden="true">
                            <span style={{ width: `${ratio}%` }} />
                          </div>
                          {cell.changeover && (
                            <span className="dist-cell-tag">{changeoverTag(cell.changeover)}</span>
                          )}
                          {entry?.ownerLabel && (
                            <span className="dist-cell-owner">{entry.ownerLabel}</span>
                          )}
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
