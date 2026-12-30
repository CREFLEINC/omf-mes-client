import { Button, SearchInput } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useState, type ReactNode } from 'react';

import { DateRangeFields } from '../../patterns/date-range-fields';
import {
  FilterMoreButton,
  HiddenFilterChips,
  hasChangedFilters,
  useFilterMore,
} from '../../patterns/filter-more';
import { Segmented } from '../../patterns/segmented';

import {
  changeProgress,
  DEFAULT_FILTERS,
  ORDER_PROGRESSES,
  toFilterChips,
  type ChipKey,
  type FilterChipNames,
  type ScheduleFilters,
} from './filters';
import { validatePeriod, type PeriodInput } from './period';
import { SelectField } from './select-field';
import type { SelectOption } from './types';

const t = messages.inboundSchedule;

export interface ScheduleFilterBarProps {
  appliedPeriod: PeriodInput;
  appliedFilters: ScheduleFilters;
  fallbackPeriod: PeriodInput;
  plantOptions: SelectOption[];
  chipNames: FilterChipNames;
  onSearch: (period: PeriodInput, filters: ScheduleFilters) => void;
  onRemoveFilter: (key: ChipKey) => void;
  onReset: () => void;
  quick: ReactNode;
  quickMore: ReactNode;
}

export const ScheduleFilterBar = ({
  appliedPeriod,
  appliedFilters,
  fallbackPeriod,
  plantOptions,
  chipNames,
  onSearch,
  onRemoveFilter,
  onReset,
  quick,
  quickMore,
}: ScheduleFilterBarProps) => {
  const reasonId = useId();
  const more = useFilterMore();

  const [period, setPeriod] = useState<PeriodInput>(appliedPeriod);
  const [filters, setFilters] = useState<ScheduleFilters>(appliedFilters);

  const { from: appliedFrom, to: appliedTo } = appliedPeriod;
  const { supplier, plant, item, q, progress, overdueOnly, stage } = appliedFilters;
  const sortKey = appliedFilters.sort?.key ?? null;
  const sortDirection = appliedFilters.sort?.direction ?? 'ascending';

  useEffect(() => {
    setPeriod({ from: appliedFrom, to: appliedTo });
  }, [appliedFrom, appliedTo]);

  useEffect(() => {
    setFilters({
      supplier,
      plant,
      item,
      q,
      progress,
      overdueOnly,
      stage,
      sort: sortKey === null ? null : { key: sortKey, direction: sortDirection },
    });
  }, [supplier, plant, item, q, progress, overdueOnly, stage, sortKey, sortDirection]);

  /** 보내면 반드시 400이 되는 기간만 막는다. 비어 있는 것은 잘못이 아니다. */
  const searchReason = filters.overdueOnly ? null : validatePeriod(period);

  const search = (): void => {
    if (searchReason !== null) return;

    onSearch(period, filters);
  };

  const changePeriod = (next: PeriodInput): void => {
    setPeriod(next);
    if (validatePeriod(next) === null) onSearch(next, appliedFilters);
  };

  const reset = (): void => {
    setPeriod(fallbackPeriod);
    setFilters(DEFAULT_FILTERS);
    onReset();
  };

  const chips = toFilterChips(appliedFilters, chipNames).filter((chip) => chip.key !== 'item');
  const hiddenChips = more.isOpen ? [] : chips;
  const isChanged = hasChangedFilters(
    { ...DEFAULT_FILTERS, ...fallbackPeriod },
    { ...filters, ...period },
    { ...appliedFilters, ...appliedPeriod },
  );

  const withAll = (options: SelectOption[]): SelectOption[] => [
    { value: '', label: t.filters.all },
    ...options,
  ];

  return (
    <>
      <div className="filter-bar">
        <div className="field-cell field-cell-unlabeled">
          <Segmented
            label={t.progressFilter.label}
            options={ORDER_PROGRESSES.map((value) => ({ value, label: t.progressFilter[value] }))}
            value={appliedFilters.progress}
            onChange={(value) => {
              const next = changeProgress(appliedPeriod, appliedFilters, value, fallbackPeriod);
              onSearch(next.period, next.filters);
            }}
          />
        </div>
        <DateRangeFields
          clearable
          startLabel={t.fields.periodFrom}
          endLabel={t.fields.periodTo}
          placeholder={messages.common.selectDate}
          disabled={overdueOnly}
          from={period.from}
          to={period.to}
          onChange={(from, to) => {
            changePeriod({ from, to });
          }}
        />
        {quick}
        <div className="field-cell field-cell-unlabeled filter-actions-end">
          <div className="filter-actions po-board-actions">
            <Button
              disabled={searchReason !== null}
              aria-describedby={searchReason === null ? undefined : reasonId}
              onClick={search}
            >
              {messages.common.search}
            </Button>
            {isChanged && (
              <Button variant="outlined" onClick={reset}>
                {messages.common.reset}
              </Button>
            )}
            <FilterMoreButton open={more.isOpen} controlsId={more.id} onToggle={more.toggle} />
          </div>
          {searchReason !== null && (
            <span id={reasonId} className="field-note">
              {searchReason}
            </span>
          )}
        </div>
      </div>
      <div id={more.id} hidden={!more.isOpen}>
        <div className="filter-bar">
          {quickMore}
          <SelectField
            wide
            label={t.fields.plant}
            options={withAll(plantOptions)}
            value={filters.plant}
            onChange={(value) => {
              setFilters((prev) => ({ ...prev, plant: value }));
            }}
          />
          <SearchInput
            label={t.fields.q}
            value={filters.q}
            onChange={(event) => {
              setFilters((prev) => ({ ...prev, q: event.target.value }));
            }}
            onSearch={search}
            clearLabel={messages.common.clear}
          />
        </div>
      </div>
      <HiddenFilterChips open={false} chips={hiddenChips} onRemove={onRemoveFilter} />
    </>
  );
};
