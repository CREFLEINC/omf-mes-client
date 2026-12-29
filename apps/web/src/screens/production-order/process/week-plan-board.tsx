import './week-plan-board.css';
import { messages } from '@omf-mes/i18n';
import type { Column } from '@crefle/web-ui';
import { Fragment, type ReactNode } from 'react';

import { useColumnWidths } from '../../../patterns/column-resize';
import { CutHint } from '../../../patterns/cut-hint';
import { PlanHint } from './plan-hint';
import { RemovablePlan, type PlanRemoval } from './plan-remove';
import { formatQty } from './process-model';

const LINE_COL = 132;
const TOTAL_COL = 84;
const SLOT_MIN = 84;

export interface WeekBoardShift {
  id: string;
  label: string;
}

interface WeekPlanBoardProps {
  dates: readonly string[];
  today: string;
  groups: readonly string[];
  shifts: readonly WeekBoardShift[];
  dateLabel: (date: string) => string;
  lineName: (group: string) => string;
  plannedClassOf: (group: string) => string | undefined;
  sectionOf: (group: string) => ReactNode;
  restDayOf: (group: string, date: string) => boolean;
  restHeaderOf: (date: string) => boolean;
  emptyOf: (group: string, date: string, shiftId: string) => boolean;
  renderCell: (group: string, date: string, shift: WeekBoardShift) => ReactNode;
  offBoardOf: (group: string, date: string) => readonly WeekBoardShift[];
  renderOffBoard: (group: string, date: string, shift: WeekBoardShift) => ReactNode;
  totals?: { lineOf: (group: string) => number; dayOf: (date: string) => number; unit: string };
  lineLabel: string;
  totalLabel: string;
}

const classes = (...names: (string | false | undefined)[]) =>
  names.filter(Boolean).join(' ') || undefined;

const totalText = (sum: number, unit?: string) =>
  sum === 0 ? '' : [formatQty(Number(sum.toFixed(6))), unit].filter(Boolean).join(' ');

export const WeekPlanBoard = ({
  dates,
  today,
  groups,
  shifts,
  dateLabel,
  lineName,
  plannedClassOf,
  sectionOf,
  restDayOf,
  restHeaderOf,
  emptyOf,
  renderCell,
  offBoardOf,
  renderOffBoard,
  totals,
  lineLabel,
  totalLabel,
}: WeekPlanBoardProps) => {
  const slots = dates.flatMap((date, day) =>
    shifts.map((shift, index) => ({
      key: `${String(day)}-${shift.id}`,
      date,
      shift,
      endsDay: index === shifts.length - 1,
    })),
  );
  const resized = useColumnWidths('omf-mes:work-planning:week-line-columns:v1', [
    { key: 'line', header: lineLabel, width: `${String(LINE_COL)}px` },
    ...slots.map(({ key, shift }): Column<unknown> => ({ key, header: shift.label })),
    ...(totals === undefined
      ? []
      : [{ key: 'total', header: totalLabel, width: `${String(TOTAL_COL)}px` }]),
  ] as Column<unknown>[]);
  const { columns } = resized;
  const flexible = columns.filter((column) => column.width === undefined).length;
  const span = columns.length;
  const slotClass = (date: string, endsDay: boolean, ...more: (string | false | undefined)[]) =>
    classes(date === today && 'is-today', endsDay && 'is-day-end', ...more);
  return (
    <div style={resized.style}>
      <table
        className="erp-wo-week-board"
        style={{ minWidth: `calc(var(--col-floor) + ${String(flexible * SLOT_MIN)}px)` }}
      >
        <colgroup>
          {columns.map((column) => (
            <col key={column.key} style={{ width: column.width }} />
          ))}
        </colgroup>
        <thead>
          <tr>
            <th scope="col" rowSpan={2} className="is-line">
              {columns[0]?.header}
            </th>
            {dates.map((date) => (
              <th
                key={date}
                scope="colgroup"
                colSpan={shifts.length}
                className={slotClass(date, true, restHeaderOf(date) && 'is-rest')}
              >
                {dateLabel(date)}
              </th>
            ))}
            {totals !== undefined && (
              <th scope="col" rowSpan={2}>
                {columns.at(-1)?.header}
              </th>
            )}
          </tr>
          <tr className="is-shifts">
            {slots.map(({ key, date, endsDay }, index) => (
              <th key={key} scope="col" className={slotClass(date, endsDay)}>
                {columns[index + 1]?.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {groups.map((group) => {
            const section = sectionOf(group);
            return [
              section !== undefined && (
                <tr key={`section-${group}`} className="erp-wo-line-section">
                  <th scope="rowgroup" colSpan={span}>
                    <span>{section}</span>
                  </th>
                </tr>
              ),
              <tr key={group}>
                <th scope="row" className={classes('is-line', plannedClassOf(group))}>
                  <CutHint className="cut-hint-text" text={lineName(group)}>
                    {lineName(group)}
                  </CutHint>
                </th>
                {dates.map((date) => {
                  const rest = restDayOf(group, date);
                  const isPast = date < today;
                  const offBoard = offBoardOf(group, date);
                  if (offBoard.length > 0)
                    return (
                      <td
                        key={date}
                        colSpan={shifts.length}
                        className={slotClass(date, true, rest && 'is-holiday')}
                      >
                        {[...shifts, ...offBoard].map((shift) => (
                          <Fragment key={shift.id}>{renderOffBoard(group, date, shift)}</Fragment>
                        ))}
                      </td>
                    );
                  if ((rest || isPast) && shifts.every((shift) => emptyOf(group, date, shift.id)))
                    return (
                      <td
                        key={date}
                        colSpan={shifts.length}
                        className={slotClass(date, true, rest ? 'is-holiday' : 'is-past')}
                      >
                        {rest && (
                          <span className="visually-hidden">
                            {messages.erpWoPlanning.common.holiday}
                          </span>
                        )}
                      </td>
                    );
                  return shifts.map((shift, index) => (
                    <td
                      key={`${date}-${shift.id}`}
                      className={slotClass(
                        date,
                        index === shifts.length - 1,
                        rest && 'is-holiday',
                        !rest && isPast && 'is-past',
                      )}
                    >
                      {renderCell(group, date, shift)}
                    </td>
                  ));
                })}
                {totals !== undefined && (
                  <td className="is-total" data-align="end">
                    {totalText(totals.lineOf(group))}
                  </td>
                )}
              </tr>,
            ];
          })}
        </tbody>
        {totals !== undefined && groups.length > 0 && (
          <tfoot>
            <tr>
              <th scope="row" className="is-line">
                {messages.erpWoPlanning.common.dayTotal}
              </th>
              {dates.map((date) => (
                <td
                  key={date}
                  colSpan={shifts.length}
                  className={slotClass(date, true, 'is-total')}
                  data-align="end"
                >
                  {totalText(totals.dayOf(date), totals.unit)}
                </td>
              ))}
              <td className="is-total" data-align="end">
                {totalText(
                  dates.reduce((sum, date) => sum + totals.dayOf(date), 0),
                  totals.unit,
                )}
              </td>
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
};

interface PlanTextProps {
  code: string;
  unit: string;
  showCode?: boolean;
  quantity: string;
  sequence?: number | undefined;
  shift?: string | undefined;
}

const PlanText = ({ code, showCode = true, quantity, unit, sequence, shift }: PlanTextProps) => (
  <>
    {showCode && <span className="erp-wo-board-code">{code}</span>}
    <span className="erp-wo-board-quantity">
      {sequence !== undefined && <span className="erp-wo-board-order">{sequence}</span>}
      {shift !== undefined && <span className="erp-wo-board-shift">{shift}</span>}
      <b>{quantity}</b>
      {unit !== '' && <span className="erp-wo-board-unit">{unit}</span>}
    </span>
  </>
);

export const BoardPlan = ({
  confirmed,
  over,
  selected,
  label,
  controls,
  onSelect,
  removal,
  showCode = true,
  ...plan
}: PlanTextProps & {
  confirmed: boolean;
  over: boolean;
  selected: boolean;
  label: string;
  controls: string;
  onSelect: () => void;
  removal?: PlanRemoval | undefined;
}) => (
  <RemovablePlan removal={removal}>
    <button
      type="button"
      className={classes('erp-wo-board-plan', showCode && 'is-other', over && 'is-over')}
      aria-label={label}
      aria-pressed={selected}
      aria-controls={controls}
      data-confirmed={confirmed}
      onClick={onSelect}
    >
      <PlanHint code={plan.code} quantity={plan.quantity} unit={plan.unit}>
        <PlanText showCode={showCode} {...plan} />
      </PlanHint>
    </button>
  </RemovablePlan>
);

export const BoardOtherPlan = ({ over, ...plan }: PlanTextProps & { over: boolean }) => (
  <PlanHint
    code={plan.code}
    quantity={plan.quantity}
    unit={plan.unit}
    className={classes('erp-wo-board-plan is-other', over && 'is-over') ?? ''}
  >
    <PlanText {...plan} />
  </PlanHint>
);
