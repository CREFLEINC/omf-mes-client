import { Button, SearchInput } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useState, type ReactNode } from 'react';

import { DateRangeFields } from '../../patterns/date-range-fields';
import {
  FilterMoreButton,
  HiddenFilterChips,
  hasChangedFilters,
  useFilterMore,
  type HiddenFilterChip,
} from '../../patterns/filter-more';

import { codePlaceholder } from './code-options';
import {
  DEFAULT_ISSUE_FILTERS,
  toIssueFilterChips,
  type IssueFilters,
  type RemovableIssueChipKey,
} from './history-filters';
import { SelectField } from './select-field';
import type { SelectOption } from './types';

const t = messages.disposalIssue;

export interface GiFilterBarProps {
  viewSwitch?: ReactNode;
  appliedFilters: IssueFilters;
  issueTypeOptions: SelectOption[];
  reasonOptions: SelectOption[];
  statusOptions: SelectOption[];
  isLocked?: boolean;
  onSearch: (filters: IssueFilters) => void;
  onRemoveFilter: (key: RemovableIssueChipKey) => void;
  onReset: () => void;
  refreshSlot?: ReactNode;
}

export const GiFilterBar = ({
  viewSwitch,
  appliedFilters,
  issueTypeOptions,
  reasonOptions,
  statusOptions,
  isLocked = false,
  onSearch,
  onRemoveFilter,
  onReset,
  refreshSlot,
}: GiFilterBarProps) => {
  const more = useFilterMore();
  const [filters, setFilters] = useState<IssueFilters>(appliedFilters);

  const {
    from: appliedFrom,
    to: appliedTo,
    issueType: appliedIssueType,
    reason: appliedReason,
    status: appliedStatus,
    q: appliedQ,
  } = appliedFilters;

  useEffect(() => {
    setFilters({
      from: appliedFrom,
      to: appliedTo,
      issueType: appliedIssueType,
      reason: appliedReason,
      status: appliedStatus,
      q: appliedQ,
    });
  }, [appliedFrom, appliedTo, appliedIssueType, appliedReason, appliedStatus, appliedQ]);

  const search = (): void => {
    onSearch(filters);
  };

  const reset = (): void => {
    setFilters(DEFAULT_ISSUE_FILTERS);
    onReset();
  };

  const nameOf = (options: readonly SelectOption[], code: string): string =>
    options.find((option) => option.value === code)?.label ?? code;

  const hiddenChips = more.isOpen
    ? []
    : toIssueFilterChips({
        ...appliedFilters,
        issueType: nameOf(issueTypeOptions, appliedFilters.issueType),
        status: nameOf(statusOptions, appliedFilters.status),
      }).flatMap((chip): HiddenFilterChip<RemovableIssueChipKey>[] =>
        chip.removeLabel !== null && (chip.key === 'issueType' || chip.key === 'status')
          ? [{ key: chip.key, label: chip.label, removeLabel: chip.removeLabel }]
          : [],
      );
  const isChanged = hasChangedFilters(DEFAULT_ISSUE_FILTERS, filters, appliedFilters);

  const codeOptions = (options: SelectOption[]): SelectOption[] =>
    options.length === 0 ? options : [{ value: '', label: t.filters.all }, ...options];

  return (
    <>
      <div className="filter-bar">
        {viewSwitch}
        <DateRangeFields
          clearable
          startLabel={t.historyFields.periodFrom}
          endLabel={t.historyFields.periodTo}
          info={t.historyFilters.periodNote}
          placeholder={messages.common.selectDate}
          disabled={isLocked}
          from={filters.from}
          to={filters.to}
          onChange={(from, to) => {
            setFilters((prev) => ({ ...prev, from, to }));
          }}
        />

        <SelectField
          label={t.historyFields.reason}
          options={codeOptions(reasonOptions)}
          value={filters.reason}
          placeholder={reasonOptions.length === 0 ? codePlaceholder() : t.filters.all}
          disabled={isLocked}
          onChange={(value) => {
            setFilters((prev) => ({ ...prev, reason: value }));
          }}
        />

        <SearchInput
          label={t.historyFields.q}
          placeholder={t.historyFilters.qPlaceholder}
          value={filters.q}
          disabled={isLocked}
          onChange={(event) => {
            setFilters((prev) => ({ ...prev, q: event.target.value }));
          }}
          onSearch={search}
          clearLabel={messages.common.clear}
        />

        <div className="field-cell field-cell-unlabeled filter-actions-end">
          <div className="filter-actions">
            <Button disabled={isLocked} onClick={search}>
              {messages.common.search}
            </Button>
            {isChanged && (
              <Button variant="outlined" disabled={isLocked} onClick={reset}>
                {messages.common.reset}
              </Button>
            )}
            <FilterMoreButton open={more.isOpen} controlsId={more.id} onToggle={more.toggle} />
            {refreshSlot}
          </div>
        </div>
      </div>

      <div id={more.id} hidden={!more.isOpen}>
        <div className="filter-bar">
          <SelectField
            label={t.historyFields.issueType}
            options={codeOptions(issueTypeOptions)}
            value={filters.issueType}
            placeholder={issueTypeOptions.length === 0 ? codePlaceholder() : t.filters.all}
            disabled={isLocked}
            onChange={(value) => {
              setFilters((prev) => ({ ...prev, issueType: value }));
            }}
          />

          <SelectField
            label={t.historyFields.status}
            options={codeOptions(statusOptions)}
            value={filters.status}
            placeholder={statusOptions.length === 0 ? codePlaceholder() : t.filters.all}
            disabled={isLocked}
            onChange={(value) => {
              setFilters((prev) => ({ ...prev, status: value }));
            }}
          />
        </div>
      </div>

      <HiddenFilterChips open={false} chips={hiddenChips} onRemove={onRemoveFilter} />
    </>
  );
};
