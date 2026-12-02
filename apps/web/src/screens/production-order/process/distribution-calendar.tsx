/**
 * 자동 분배 교대 달력(사용자 결정 2026-12-02 「C안」) — 앞 두 열은 생산 라인 · 교대(사용자 지시 2026-12-02 「생산라인을 컬럼으로」),
 * 나머지 칸은 날짜. 칸마다 분배 수량과 최대 생산 가능
 * 수량(교대 시간 ÷ 표준 C/T)을 같이 보이고, 칸에서 수량을 바로 고친다. 7일씩 넘겨 본다.
 */
import { useState } from 'react';
import { IconButton, TextField } from '@crefle/web-ui';
import { formatQty } from './process-model';
import type { DistributionCell } from './segmented-distribution-model';

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
const DAYS_PER_PAGE = 7;

export const cellKey = (date: string, lineId: string, shiftId: string) =>
  `${date}|${lineId}|${shiftId}`;

export interface CalendarShiftRow {
  shiftId: string;
  label: string;
  /** 「07:00~20:00」 — 교대를 모르면 없다. */
  time?: string;
}
export interface CalendarLine {
  lineId: string;
  lineName: string;
  shifts: readonly CalendarShiftRow[];
}
/** 칸에 넣을 수량 — 분배 결과(또는 고친 값). */
export interface CalendarEntry {
  key: string;
  qty: string;
  editable: boolean;
  /** 다건에서 칸 주인 — ERP W/O 번호. */
  ownerLabel?: string;
}

const weekday = (date: string) => WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()]!;
const number = (value: string) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

export const DistributionCalendar = ({
  dates,
  lines,
  cells,
  entries,
  unit,
  disabled,
  legend,
  onChange,
}: {
  dates: readonly string[];
  lines: readonly CalendarLine[];
  cells: ReadonlyMap<string, DistributionCell>;
  entries: ReadonlyMap<string, CalendarEntry>;
  unit: string;
  disabled: boolean;
  legend: readonly string[];
  onChange: (entryKey: string, value: string) => void;
}) => {
  const pages = Math.max(1, Math.ceil(dates.length / DAYS_PER_PAGE));
  const [page, setPage] = useState(0);
  const current = Math.min(page, pages - 1);
  const visible = dates.slice(current * DAYS_PER_PAGE, (current + 1) * DAYS_PER_PAGE);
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
    <section className="dist-calendar" aria-label="교대별 분배 미리보기">
      <div className="dist-calendar-head">
        <h3 className="section-title">교대별 분배 미리보기</h3>
        {visible.length > 0 && (
          <div className="dist-calendar-nav">
            <IconButton
              icon="chevron_left"
              size="sm"
              aria-label="이전 주"
              disabled={current === 0}
              onClick={() => setPage(current - 1)}
            />
            <span>
              {visible[0]} ~ {visible.at(-1)}
            </span>
            <IconButton
              icon="chevron_right"
              size="sm"
              aria-label="다음 주"
              disabled={current >= pages - 1}
              onClick={() => setPage(current + 1)}
            />
          </div>
        )}
      </div>
      <div className="dist-calendar-frame">
        <table className="dist-calendar-table">
          <caption className="visually-hidden">
            날짜와 교대별 분배 수량과 최대 생산 가능 수량
          </caption>
          <colgroup>
            <col className="dist-calendar-line-col" />
            <col className="dist-calendar-label-col" />
            {visible.map((date) => (
              <col key={date} />
            ))}
          </colgroup>
          <thead>
            <tr>
              <th scope="col">생산 라인</th>
              <th scope="col">교대</th>
              {visible.map((date) => (
                <th
                  key={date}
                  scope="col"
                  className={
                    holidayDates.has(date) || weekday(date) === '일' ? 'is-rest' : undefined
                  }
                >
                  <time dateTime={date}>
                    {date.slice(5)} {weekday(date)}
                  </time>
                </th>
              ))}
            </tr>
          </thead>
          {lines.map((line) => (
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
                    {shift.time && <small>{shift.time}</small>}
                  </th>
                  {visible.map((date) => {
                    const key = cellKey(date, line.lineId, shift.shiftId);
                    const cell = cells.get(key);
                    const entry = entries.get(key);
                    if (cell === undefined) return <td key={date} className="is-outside" />;
                    if (cell.takenBy !== undefined && entry === undefined)
                      return (
                        <td key={date} className="is-taken">
                          <span className="dist-cell-note">계획 있음</span>
                          <span className="dist-cell-owner">{cell.takenBy}</span>
                        </td>
                      );
                    if (cell.holiday && entry === undefined)
                      return (
                        <td key={date} className="is-holiday">
                          휴일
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
                    const label = `${date} ${line.lineName} ${shift.label} 분배 수량`;
                    return (
                      <td
                        key={date}
                        className={`${placed > 0 ? 'is-filled' : 'is-empty'}${over ? ' is-over' : ''}`}
                      >
                        <div className="dist-cell-qty">
                          {entry?.editable ? (
                            <TextField
                              size="md"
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
                          <span className="dist-cell-tag">
                            {[
                              ...(cell.changeover.moldChange ? ['금형 교체'] : []),
                              ...(cell.changeover.purge ? ['퍼징'] : []),
                            ].join(', ')}
                          </span>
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
          ))}
          <tfoot>
            <tr>
              <th scope="row" colSpan={2}>
                일 합계
              </th>
              {visible.map((date) => (
                <td key={date}>
                  {formatQty(dayTotal(date))} {unit}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
      {legend.length > 0 && (
        <ul className="dist-calendar-legend" aria-label="가동 시간 기준">
          {legend.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      )}
    </section>
  );
};
