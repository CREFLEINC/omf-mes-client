import { Button, Icon, IconButton } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useCallback, useEffect, useId, useRef, useState } from 'react';

import { DateRangeFields } from '../../patterns/date-range-fields';
import { Select } from '../../patterns/select';
import { FieldLabel } from './field-label';
import {
  MAX_PERIOD_DAYS,
  QUICK_PERIODS,
  periodProblemOf,
  quickPeriodOf,
  type DashboardFilters,
  type PeriodProblem,
  type QuickPeriod,
} from './filters';

const QUICK_MATCH_ORDER: readonly QuickPeriod[] = [
  'thisMonth',
  ...QUICK_PERIODS.filter((quick) => quick !== 'thisMonth'),
];

const t = messages.dashboard;

export interface DashboardFilterBarProps {
  filters: DashboardFilters;
  onChange: (filters: DashboardFilters) => void;
  onRefresh: () => void;
  isRefreshing: boolean;
  today: string;
  periodError?: string;
}

const problemText = (problem: PeriodProblem): string => {
  switch (problem) {
    case 'order':
      return t.filters.periodOrder;
    case 'tooLong':
      return t.filters.periodTooLong(MAX_PERIOD_DAYS);
    case 'future':
      return t.filters.periodFuture;
  }
};

export const DashboardFilterBar = ({
  filters,
  onChange,
  onRefresh,
  isRefreshing,
  today,
  periodError,
}: DashboardFilterBarProps) => {
  const periodId = useId();
  const panelId = `${periodId}-panel`;
  const [open, setOpen] = useState(false);
  const pressedInside = useRef(false);
  const periodNoteId = `${periodId}-note`;
  const [problem, setProblem] = useState<PeriodProblem | null>(null);
  const [customPicked, setCustomPicked] = useState(false);
  const [draft, setDraft] = useState<{ from: string; to: string } | null>(null);
  const shownFrom = filters.dateFrom === '' ? today : filters.dateFrom;
  const shownTo = filters.dateTo === '' ? today : filters.dateTo;
  const periodNote = problem === null ? periodError : problemText(problem);
  const matchedQuick = QUICK_MATCH_ORDER.find((quick) => {
    const [from, to] = quickPeriodOf(quick, today);

    return from === shownFrom && to === shownTo;
  });
  const selected: QuickPeriod | 'custom' =
    customPicked || matchedQuick === undefined ? 'custom' : matchedQuick;

  const applyPeriod = (from: string, to: string): void => {
    const found = periodProblemOf(from, to, today);
    setProblem(found);
    if (found === null) {
      setDraft(null);
      onChange({ ...filters, dateFrom: from, dateTo: to });
    }
  };

  const editPeriod = (from: string, to: string): void => {
    setDraft({ from, to });
    if (from === '' || to === '') return;
    applyPeriod(from, to);
  };

  const close = useCallback((): void => {
    setOpen(false);
    setDraft(null);
    setProblem(null);
    setCustomPicked(false);
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    pressedInside.current = false;
    const onPointerDown = (): void => {
      if (!pressedInside.current) close();
      pressedInside.current = false;
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !event.defaultPrevented) close();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);

    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, close]);

  useEffect(() => {
    if (periodError !== undefined) setOpen(true);
  }, [periodError]);

  const summary =
    matchedQuick === undefined ? `${shownFrom} ~ ${shownTo}` : t.filters.quick[matchedQuick];

  return (
    <div className="dashboard-toolbar">
      <div
        className="dashboard-period-fold"
        onPointerDownCapture={() => {
          pressedInside.current = true;
        }}
      >
        <Button
          variant="text"
          size="sm"
          className="dashboard-period-toggle"
          leadingIcon={<Icon name="calendar_month" size={18} />}
          trailingIcon={<Icon name={open ? 'expand_less' : 'expand_more'} size={18} />}
          aria-label={t.filters.periodButton(summary)}
          aria-expanded={open}
          aria-controls={open ? panelId : undefined}
          onClick={() => {
            if (open) close();
            else setOpen(true);
          }}
        >
          {summary}
        </Button>
        {open && (
          <div
            id={panelId}
            className="filter-bar dashboard-filter-bar dashboard-period-panel"
            role="group"
            aria-label={t.filters.period}
          >
            <div className="field-cell dashboard-period-cell">
              <FieldLabel htmlFor={periodId} label={t.filters.period} />
              <div className="dashboard-period">
                <Select
                  id={periodId}
                  className="dashboard-period-select"
                  options={[...QUICK_PERIODS, 'custom' as const].map((key) => ({
                    value: key,
                    label: key === 'custom' ? t.filters.customPeriod : t.filters.quick[key],
                  }))}
                  value={selected}
                  onChange={(value) => {
                    if (value === 'custom') {
                      setCustomPicked(true);
                      return;
                    }
                    const quick = QUICK_PERIODS.find((key) => key === value);
                    if (quick === undefined) return;
                    setCustomPicked(false);
                    const [from, to] = quickPeriodOf(quick, today);
                    applyPeriod(from, to);
                    setOpen(false);
                  }}
                />
                <DateRangeFields
                  hideLabels
                  startLabel={messages.common.startDate}
                  endLabel={messages.common.endDate}
                  max={today}
                  from={draft?.from ?? shownFrom}
                  to={draft?.to ?? shownTo}
                  disabled={selected !== 'custom'}
                  invalid={periodNote !== undefined}
                  describedBy={periodNote === undefined ? undefined : periodNoteId}
                  onChange={editPeriod}
                />
              </div>
              {periodNote !== undefined && (
                <span id={periodNoteId} className="field-error" role="alert">
                  {periodNote}
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      <IconButton
        icon="refresh"
        className="dashboard-refresh-button"
        aria-label={t.filters.refresh}
        title={t.filters.refresh}
        aria-busy={isRefreshing}
        disabled={isRefreshing}
        onClick={onRefresh}
      />
    </div>
  );
};
