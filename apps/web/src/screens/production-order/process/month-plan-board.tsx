import type { ReactNode } from 'react';
import { compactQty, dotDate, weekLabel, weeksOf } from './board-period';
import { formatQty } from './process-model';

/**
 * 생산 라인별 편성 — 월 보기(사용자 결정 2026-12-02 「A안 — 한 줄 달력, 요일은 표시하지 않음」).
 *
 * 주 보기와 같은 줄(생산 라인 × 교대)에 1일 ~ 말일 칸을 한 줄로 늘어놓는다. 칸이 좁아(약 30px) 칸에는 수량만(`renderCell`
 * 이 그린다), 머리는 주 띠(「1주 12.01 ~ 12.06」)와 날짜 숫자 두 줄, 주가 바뀌는 월요일 앞은 굵은 선. 쉬는 날과 지난 날의
 * 빈 칸은 빗금이고 라인의 교대 칸이 모두 비면 세로로 합친다(주 보기와 같다). 표 아래 일 합계 · 주 합계. 판보다 넓으면 가로로 넘기고 생산
 * 라인 · 교대 열은 붙어 있다.
 */
export interface MonthBoardShiftRow {
  id: string;
  label: string;
}

interface MonthPlanBoardProps {
  dates: readonly string[];
  today: string;
  groups: readonly string[];
  lineName: (group: string) => string;
  shiftRowsOf: (group: string) => readonly MonthBoardShiftRow[];
  /** 그 라인이 쉬는 날(캘린더 휴일, 정해지지 않았으면 일요일). */
  restDayOf: (group: string, date: string) => boolean;
  /** 머리 날짜를 빨갛게 — 보이는 라인 중 하나라도 쉬는 날. */
  restHeaderOf: (date: string) => boolean;
  /** 그 칸(라인 · 날 · 교대)에 계획이 없다. */
  emptyOf: (group: string, date: string, shiftId: string) => boolean;
  renderCell: (group: string, date: string, shiftId: string) => ReactNode;
  /** 이 화면 계획의 날 합계 — 단위가 하나일 때만 준다(없으면 합계 줄을 두지 않는다). */
  totals?: { dayOf: (date: string) => number; unit: string };
  lineLabel: string;
  shiftLabel: string;
}

/* 생산 라인 · 교대 열은 주 보기와 같은 폭 — 주 ↔ 월을 오가도 왼쪽 두 열이 움직이지 않는다. */
const MONTH_LINE_COL = 136;
const MONTH_SHIFT_COL = 88;
/* 날짜 칸 최소 폭 — 수량 칩 「390」 · 「1.2k」가 들어가는 26px(좌우 배치 판 약 1,050px 에 31일이 들어간다). */
const MONTH_DAY_MIN = 26;

const classes = (...names: (string | false | undefined)[]) =>
  names.filter(Boolean).join(' ') || undefined;

const isMonday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay() === 1;

export const MonthPlanBoard = ({
  dates,
  today,
  groups,
  lineName,
  shiftRowsOf,
  restDayOf,
  restHeaderOf,
  emptyOf,
  renderCell,
  totals,
  lineLabel,
  shiftLabel,
}: MonthPlanBoardProps) => {
  const weeks = weeksOf(dates);
  const first = dates[0] ?? today;
  /* 주가 바뀌는 월요일 앞은 굵은 선 — 첫 칸은 교대 열 굵은 선이 이미 있다. */
  const dayClass = (date: string, index: number, ...more: (string | false | undefined)[]) =>
    classes(date === today && 'is-today', index > 0 && isMonday(date) && 'is-week-start', ...more);
  const weekSum = (week: { dates: string[] }) =>
    totals ? week.dates.reduce((sum, date) => sum + totals.dayOf(date), 0) : 0;
  return (
    <div className="erp-wo-month-scroll">
      {/* 날짜 칸은 판 폭을 나눠 쓰되 26px 아래로는 좁히지 않는다 — 그보다 좁은 판에서는 가로로 넘긴다. */}
      <table
        className="erp-wo-month-table"
        style={{ minWidth: `${MONTH_LINE_COL + MONTH_SHIFT_COL + dates.length * MONTH_DAY_MIN}px` }}
      >
        <colgroup>
          <col style={{ width: MONTH_LINE_COL }} />
          <col style={{ width: MONTH_SHIFT_COL }} />
          {dates.map((date) => (
            <col key={date} />
          ))}
        </colgroup>
        {/* 화면 공용 표 규칙이 칸 글자를 왼쪽으로 붙이므로(!important) 글자는 안쪽 블록에서 가운데 · 오른쪽으로 둔다. */}
        <thead>
          <tr className="erp-wo-month-weeks">
            <th scope="col" rowSpan={2} className="erp-wo-month-line-head">
              <span className="erp-wo-month-head">{lineLabel}</span>
            </th>
            <th scope="col" rowSpan={2} className="erp-wo-month-shift-head">
              <span className="erp-wo-month-head">{shiftLabel}</span>
            </th>
            {weeks.map((week, index) => (
              <th
                key={week.monday}
                scope="colgroup"
                colSpan={week.dates.length}
                className={classes(index > 0 && 'is-week-start')}
              >
                <span className="erp-wo-month-head">
                  {/* 이틀 이하인 띠에는 이름도 들어가지 않는다 — 읽기용으로만 둔다. 사흘이면 이름만. */}
                  <span
                    className={week.dates.length > 2 ? 'erp-wo-month-week-name' : 'visually-hidden'}
                  >
                    {weekLabel(week.monday, first)}
                  </span>
                  {week.dates.length > 3 && (
                    <span className="erp-wo-month-week-range">
                      {dotDate(week.dates[0]!)} ~ {dotDate(week.dates.at(-1)!)}
                    </span>
                  )}
                </span>
              </th>
            ))}
          </tr>
          <tr className="erp-wo-month-days">
            {dates.map((date, index) => (
              <th
                key={date}
                scope="col"
                aria-label={`${Number(date.slice(5, 7))}월 ${Number(date.slice(8))}일`}
                className={dayClass(date, index, restHeaderOf(date) && 'is-rest')}
              >
                <span className="erp-wo-month-head">{Number(date.slice(8))}</span>
              </th>
            ))}
          </tr>
        </thead>
        {groups.map((group) => {
          const shiftRows = shiftRowsOf(group);
          /* 지난 날의 빈 칸도 휴일처럼 빗금 · 세로로 합친다(사용자 지시 2026-12-03). */
          const merged = new Set(
            dates.filter(
              (date) =>
                (restDayOf(group, date) || date < today) &&
                shiftRows.every((shiftRow) => emptyOf(group, date, shiftRow.id)),
            ),
          );
          return (
            <tbody key={group} className="erp-wo-month-line">
              {shiftRows.map((shiftRow, rowIndex) => (
                <tr key={shiftRow.id}>
                  {rowIndex === 0 && (
                    <th
                      scope="rowgroup"
                      rowSpan={shiftRows.length}
                      className="erp-wo-month-line-name"
                    >
                      <span title={lineName(group)}>{lineName(group)}</span>
                    </th>
                  )}
                  <th scope="row" className="erp-wo-month-shift">
                    <span className="erp-wo-month-head">{shiftRow.label}</span>
                  </th>
                  {dates.map((date, index) => {
                    if (merged.has(date))
                      return rowIndex === 0 ? (
                        <td
                          key={date}
                          rowSpan={shiftRows.length}
                          className={dayClass(
                            date,
                            index,
                            restDayOf(group, date) ? 'is-holiday' : 'is-past',
                          )}
                        >
                          {restDayOf(group, date) && <span className="visually-hidden">휴일</span>}
                        </td>
                      ) : null;
                    const rest = restDayOf(group, date);
                    return (
                      <td
                        key={date}
                        className={dayClass(
                          date,
                          index,
                          rest && 'is-holiday',
                          !rest && date < today && emptyOf(group, date, shiftRow.id) && 'is-past',
                        )}
                      >
                        {renderCell(group, date, shiftRow.id)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          );
        })}
        {/* 일 합계(칸이 좁아 수량만, 비면 비움) · 주 합계(주 띠마다) — 이 화면 계획만, 단위가 하나일 때. */}
        {totals && groups.length > 0 && (
          <tfoot>
            <tr>
              <th scope="row" colSpan={2}>
                <span className="erp-wo-month-head">일 합계</span>
              </th>
              {dates.map((date, index) => {
                const sum = totals.dayOf(date);
                return (
                  <td
                    key={date}
                    className={dayClass(date, index)}
                    aria-label={sum ? `${formatQty(sum)} ${totals.unit}` : undefined}
                  >
                    <span className="erp-wo-month-total">{sum ? compactQty(sum) : ''}</span>
                  </td>
                );
              })}
            </tr>
            <tr className="erp-wo-month-week-totals">
              <th scope="row" colSpan={2}>
                <span className="erp-wo-month-head">주 합계</span>
              </th>
              {weeks.map((week, index) => {
                const sum = Number(weekSum(week).toFixed(6));
                return (
                  <td
                    key={week.monday}
                    colSpan={week.dates.length}
                    className={classes(index > 0 && 'is-week-start')}
                    data-empty={sum === 0 || undefined}
                  >
                    <span className="erp-wo-month-total">
                      {sum === 0 ? '—' : `${formatQty(sum)} ${totals.unit}`}
                    </span>
                  </td>
                );
              })}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
};
