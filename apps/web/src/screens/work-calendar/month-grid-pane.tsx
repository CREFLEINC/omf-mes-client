import { Button, type Column, EmptyState, SkeletonText, Table } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { DayBadge } from './day-badge';
import { statusLabel } from './day-badge';
import { byDate, dayStatusOf, partialHours, type WorkCalendarDay } from './day-status';
import {
  buildMonthWeeks,
  dayOfMonth,
  shiftMonth,
  type MonthWeek,
  type YearMonth,
} from './month-grid';

const t = messages.workCalendar.grid;
const bulkText = messages.workCalendar.bulk;

export interface MonthGridPaneProps {
  calendarName: string | null;
  onEditCalendar: () => void;
  yearMonth: YearMonth;
  onChangeMonth: (next: YearMonth) => void;
  days: readonly WorkCalendarDay[];
  isLoading: boolean;
  onPickDay: (date: string) => void;
  onBulkApply: () => void;
  loadError: ReactNode;
}

export const MonthGridPane = ({
  calendarName,
  onEditCalendar,
  yearMonth,
  onChangeMonth,
  days,
  isLoading,
  onPickDay,
  onBulkApply,
  loadError,
}: MonthGridPaneProps) => {
  const byDay = byDate(days);

  const columns: Column<MonthWeek>[] = t.weekdays.map((label, index) => ({
    key: `weekday-${String(index)}`,
    header: label,
    render: (week) => {
      const cell = week.cells[index];
      const date = cell?.date ?? null;

      if (date === null) return null;

      const day = byDay.get(date);
      const hours = partialHours(day);

      return (
        <button
          type="button"
          className="calendar-cell"
          aria-label={t.pickDay(date, statusLabel(dayStatusOf(day)))}
          onClick={() => onPickDay(date)}
        >
          <span className="calendar-cell-date">{dayOfMonth(date)}</span>
          <DayBadge status={dayStatusOf(day)} />
          {hours !== null && <span className="field-note">{hours}</span>}
        </button>
      );
    },
  }));

  const gridSlot = (): ReactNode => {
    if (calendarName === null) {
      return <EmptyState size="sm" live title={t.title} description={t.pickCalendar} />;
    }

    if (loadError !== null && loadError !== undefined) return loadError;

    if (isLoading) {
      return (
        <div role="status" aria-label={t.loading}>
          <SkeletonText lines={5} />
        </div>
      );
    }

    return (
      <div className="wide-table">
        <Table
          density="compact"
          caption={<span className="work-calendar-table-caption">{t.title}</span>}
          columns={columns}
          rows={buildMonthWeeks(yearMonth)}
          getRowId={(week) => week.key}
        />
      </div>
    );
  };

  return (
    <section className="pane work-calendar-pane work-calendar-grid-pane" aria-label={t.title}>
      <h2 className="pane-title">{t.title}</h2>
      <div className="work-calendar-month-toolbar">
        <div className="work-calendar-month-navigation">
          <div className="filter-actions">
            <Button variant="outlined" onClick={() => onChangeMonth(shiftMonth(yearMonth, -1))}>
              {t.previousMonth}
            </Button>
            <Button variant="outlined" onClick={() => onChangeMonth(shiftMonth(yearMonth, 1))}>
              {t.nextMonth}
            </Button>
          </div>
          <strong>{t.monthLabel(yearMonth.year, yearMonth.month)}</strong>
        </div>
        {calendarName !== null && (
          <div className="work-calendar-month-context">
            <span className="field-note">{calendarName}</span>
            <div className="filter-actions">
              <Button variant="outlined" onClick={onBulkApply}>
                {bulkText.open}
              </Button>
              <Button variant="outlined" onClick={onEditCalendar}>
                {messages.workCalendar.actions.editCalendar}
              </Button>
            </div>
          </div>
        )}
      </div>

      {gridSlot()}
    </section>
  );
};
