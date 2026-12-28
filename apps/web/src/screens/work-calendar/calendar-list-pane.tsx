import {
  Button,
  Checkbox,
  type Column,
  EmptyState,
  SearchInput,
  SkeletonText,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useEffect, useState } from 'react';

import { CutHint } from '../../patterns/cut-hint';
import { hasChangedFilters } from '../../patterns/filter-more';
import { ListTable } from '../../patterns/list-table';
import { UsageChip } from '../../patterns/usage-chip';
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
    { key: 'calendarCode', header: t.fields.calendarCode, width: '240px', align: 'center' },
    {
      key: 'calendarName',
      header: t.fields.calendarName,
      render: (row) => (
        <CutHint className="cut-hint-text" text={row.calendarName}>
          {row.calendarName}
        </CutHint>
      ),
    },
    {
      key: 'isActive',
      header: t.fields.isActive,
      width: '96px',
      align: 'center',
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
      <ListTable
        label={t.listTitle}
        storageKey="omf-mes:work-calendar:columns:calendars"
        columns={columns}
        rows={items}
        getRowId={(row) => String(row.workCalendarId)}
        pick={{
          currentId: selectedId === null ? null : String(selectedId),
          onPick: onSelect,
        }}
        empty={emptySlot}
      />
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
