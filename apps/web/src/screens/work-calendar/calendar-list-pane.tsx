import {
  Button,
  Checkbox,
  type Column,
  EmptyState,
  SearchInput,
  SkeletonText,
  Table,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useEffect, useState } from 'react';

import { hasChangedFilters } from '../../patterns/filter-more';

import { UsageChip } from '../../patterns/usage-chip';
import { ROW_PICK_CLASS, rowPickHandlers } from '../../patterns/row-pick';
import { defaultCalendarFilters } from './filters';
import type { CalendarFilters, WorkCalendar } from './types';

export interface CalendarListPaneProps {
  items: WorkCalendar[];
  isLoading: boolean;
  appliedFilters: CalendarFilters;
  onApplyFilters: (next: CalendarFilters) => void;
  onSelect: (calendar: WorkCalendar) => void;
  selectedId: number | null;
  loadError: ReactNode;
  head?: ReactNode;
}

const t = messages.workCalendar;

interface DraftFilters {
  q: string;
}

const draftOf = (filters: CalendarFilters): DraftFilters => ({ q: filters.q });

const hasAnyFilter = (filters: CalendarFilters): boolean =>
  filters.q !== '' || filters.includeInactive;

export const CalendarListPane = ({
  items,
  isLoading,
  appliedFilters,
  onApplyFilters,
  onSelect,
  selectedId,
  loadError,
  head,
}: CalendarListPaneProps) => {
  const [draft, setDraft] = useState<DraftFilters>(draftOf(appliedFilters));
  const { q: appliedQ } = appliedFilters;

  useEffect(() => {
    setDraft({ q: appliedQ });
  }, [appliedQ]);

  const applyDraft = (overrides: Partial<DraftFilters> = {}): void => {
    onApplyFilters({ ...appliedFilters, ...draft, ...overrides });
  };

  const resetAll = (): void => {
    setDraft(draftOf(defaultCalendarFilters));
    onApplyFilters(defaultCalendarFilters);
  };

  const columns: Column<WorkCalendar>[] = [
    {
      key: 'calendarCode',
      header: t.fields.calendarCode,
      width: '240px',
      render: (row) => (
        <button
          type="button"
          className={`link-cell ${ROW_PICK_CLASS}`}
          aria-current={row.workCalendarId === selectedId ? 'true' : undefined}
          onClick={() => onSelect(row)}
        >
          {row.calendarCode}
        </button>
      ),
    },
    { key: 'calendarName', header: t.fields.calendarName },
    {
      key: 'isActive',
      header: t.fields.isActive,
      align: 'center',
      width: '96px',
      render: (row) => <UsageChip isActive={row.isActive} />,
    },
  ];

  const emptySlot = hasAnyFilter(appliedFilters) ? (
    <EmptyState
      size="sm"
      live
      title={t.empty.noMatchTitle}
      description={t.empty.noMatchDescription}
      action={
        <Button variant="outlined" onClick={resetAll}>
          {messages.common.reset}
        </Button>
      }
    />
  ) : (
    <EmptyState size="sm" live title={t.empty.noneTitle} description={t.empty.noneDescription} />
  );

  const listSlot = (): ReactNode => {
    if (loadError !== null && loadError !== undefined) return loadError;

    if (isLoading) {
      return (
        <div role="status" aria-label={t.loading.calendars}>
          <SkeletonText lines={3} />
        </div>
      );
    }

    return (
      <div className="wide-table work-calendar-table work-calendar-list-table" {...rowPickHandlers}>
        <Table
          density="compact"
          caption={<span className="work-calendar-table-caption">{t.listTitle}</span>}
          columns={columns}
          rows={items}
          getRowId={(row) => String(row.workCalendarId)}
          empty={emptySlot}
        />
      </div>
    );
  };

  return (
    <section className="pane work-calendar-pane" aria-label={t.listTitle}>
      {head ?? <h2 className="pane-title">{t.listTitle}</h2>}
      <div className="filter-bar work-calendar-filter">
        <SearchInput
          label={t.filters.searchLabel}
          placeholder={t.filters.searchPlaceholder}
          value={draft.q}
          onChange={(event) => setDraft({ q: event.target.value })}
          onSearch={(value) => applyDraft({ q: value })}
          clearLabel={messages.common.clear}
        />
        <div className="work-calendar-filter-footer">
          <Checkbox
            checked={appliedFilters.includeInactive}
            onChange={(event) =>
              onApplyFilters({ ...appliedFilters, includeInactive: event.target.checked })
            }
          >
            {messages.common.includeInactive}
          </Checkbox>
          <div className="filter-actions">
            <Button onClick={() => applyDraft()}>{messages.common.search}</Button>
            {hasChangedFilters(
              defaultCalendarFilters,
              { ...appliedFilters, ...draft },
              appliedFilters,
            ) && (
              <Button variant="outlined" onClick={resetAll}>
                {messages.common.reset}
              </Button>
            )}
          </div>
        </div>
      </div>

      {listSlot()}
    </section>
  );
};
