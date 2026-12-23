import type { ReactNode } from 'react';
import { messages } from '@omf-mes/i18n';
import { compactQty, dotDate, weekLabel, weeksOf } from './board-period';
import { formatQty } from './process-model';
import { LineSectionRow, type LineSection } from './line-section-row';

const t = messages.erpWoPlanning;

export interface MonthBoardShiftRow {
  id: string;
  label: string;
}

interface MonthPlanBoardProps {
  dates: readonly string[];
  today: string;
  groups: readonly string[];
  lineName: (group: string) => string;
  plannedClassOf?: (group: string, shiftId?: string) => string | undefined;
  sectionOf?: (group: string) => LineSection | undefined;
  /** 접혀서 라인이 하나도 없는 구역의 제목 */
  closedSection?: LineSection | undefined;
  shiftRowsOf: (group: string) => readonly MonthBoardShiftRow[];
  restDayOf: (group: string, date: string) => boolean;
  restHeaderOf: (date: string) => boolean;
  emptyOf: (group: string, date: string, shiftId: string) => boolean;
  renderCell: (group: string, date: string, shiftId: string) => ReactNode;
  totals?: { dayOf: (date: string) => number; unit: string };
  lineLabel: string;
  shiftLabel: string;
}

const MONTH_LINE_COL = 136;
const MONTH_SHIFT_COL = 88;
const MONTH_DAY_MIN = 26;

const classes = (...names: (string | false | undefined)[]) =>
  names.filter(Boolean).join(' ') || undefined;

const isMonday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay() === 1;

export const MonthPlanBoard = ({
  dates,
  today,
  groups,
  lineName,
  plannedClassOf = () => undefined,
  sectionOf = () => undefined,
  closedSection,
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
  const dayClass = (date: string, index: number, ...more: (string | false | undefined)[]) =>
    classes(date === today && 'is-today', index > 0 && isMonday(date) && 'is-week-start', ...more);
  const weekSum = (week: { dates: string[] }) =>
    totals ? week.dates.reduce((sum, date) => sum + totals.dayOf(date), 0) : 0;
  return (
    <div className="erp-wo-month-scroll">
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
                aria-label={t.period.day(Number(date.slice(5, 7)), Number(date.slice(8)))}
                className={dayClass(date, index, restHeaderOf(date) && 'is-rest')}
              >
                <span className="erp-wo-month-head">{Number(date.slice(8))}</span>
              </th>
            ))}
          </tr>
        </thead>
        {groups.map((group) => {
          const shiftRows = shiftRowsOf(group);
          const merged = new Set(
            dates.filter(
              (date) =>
                (restDayOf(group, date) || date < today) &&
                shiftRows.every((shiftRow) => emptyOf(group, date, shiftRow.id)),
            ),
          );
          const section = sectionOf(group);
          return (
            <tbody key={group} className="erp-wo-month-line">
              {section !== undefined && (
                <LineSectionRow section={section} colSpan={dates.length + 2} />
              )}
              {shiftRows.map((shiftRow, rowIndex) => (
                <tr key={shiftRow.id}>
                  {rowIndex === 0 && (
                    <th
                      scope="rowgroup"
                      rowSpan={shiftRows.length}
                      className={classes('erp-wo-month-line-name', plannedClassOf(group))}
                    >
                      <span title={lineName(group)}>{lineName(group)}</span>
                    </th>
                  )}
                  <th
                    scope="row"
                    className={classes('erp-wo-month-shift', plannedClassOf(group, shiftRow.id))}
                  >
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
                          {restDayOf(group, date) && (
                            <span className="visually-hidden">{t.common.holiday}</span>
                          )}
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
        {closedSection !== undefined && (
          <tbody>
            <LineSectionRow section={closedSection} colSpan={dates.length + 2} />
          </tbody>
        )}
        {totals && groups.length > 0 && (
          <tfoot>
            <tr>
              <th scope="row" colSpan={2}>
                <span className="erp-wo-month-head">{t.common.dayTotal}</span>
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
                <span className="erp-wo-month-head">{t.monthBoard.weekTotal}</span>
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
