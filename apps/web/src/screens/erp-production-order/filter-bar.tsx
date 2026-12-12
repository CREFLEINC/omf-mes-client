import { Button, SearchInput } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useState } from 'react';

import { DateRangeFields } from '../../patterns/date-range-fields';
import {
  FilterMoreButton,
  HiddenFilterChips,
  hasChangedFilters,
  useFilterMore,
  type HiddenFilterChip,
} from '../../patterns/filter-more';
import {
  FIT_PLACEHOLDER_CLASS,
  useFitPlaceholderWidth,
} from '../../patterns/fit-placeholder-width';
import { ItemSelect } from '../../patterns/item-select';
import { Select } from '../../patterns/select';
import { DEFAULT_FILTERS, type ErpProductionOrderFilters } from './filters';
import type { SelectOption } from './types';

const t = messages.erpProductionOrder;

interface FilterSelectProps {
  label: string;
  options: SelectOption[];
  value: string;
  onChange: (value: string) => void;
}

const FilterSelect = ({ label, options, value, onChange }: FilterSelectProps) => {
  const id = useId();
  return (
    <div className="field-cell erp-wo-select-field">
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      <Select
        id={id}
        options={[{ value: '', label: t.filters.all }, ...options]}
        value={value}
        onChange={onChange}
      />
    </div>
  );
};

interface ItemFieldProps {
  value: string;
  onChange: (value: string) => void;
}

const ItemField = ({ value, onChange }: ItemFieldProps) => {
  const id = useId();
  return (
    <div className="field-cell erp-wo-select-field">
      <label className="field-label" htmlFor={id}>
        {t.filters.itemSelect}
      </label>
      <ItemSelect
        id={id}
        includeInactive
        leadingOptions={[{ value: '', label: t.filters.all }]}
        value={value}
        onChange={onChange}
      />
    </div>
  );
};

export interface ErpProductionOrderFilterBarProps {
  appliedFilters: ErpProductionOrderFilters;
  statusOptions: SelectOption[];
  onSearch: (filters: ErpProductionOrderFilters) => void;
  onReset: () => void;
}

export const ErpProductionOrderFilterBar = ({
  appliedFilters,
  statusOptions,
  onSearch,
  onReset,
}: ErpProductionOrderFilterBarProps) => {
  const [draft, setDraft] = useState(appliedFilters);
  const searchRef = useFitPlaceholderWidth(t.values.searchPlaceholder);
  const more = useFilterMore();
  const { q, item, status, from, to, progress } = appliedFilters;
  useEffect(
    () => setDraft((current) => ({ ...current, q, item, status, from, to })),
    [q, item, status, from, to],
  );

  const update = <K extends keyof ErpProductionOrderFilters>(
    key: K,
    value: ErpProductionOrderFilters[K],
  ) => setDraft((current) => ({ ...current, [key]: value }));
  const search = (): void => {
    onSearch({ ...draft, progress });
  };
  const reset = (): void => {
    setDraft(DEFAULT_FILTERS);
    onReset();
  };

  const isChanged = hasChangedFilters(DEFAULT_FILTERS, { ...draft, progress }, appliedFilters);
  const hiddenChips: HiddenFilterChip<'status'>[] = [
    ...(status === ''
      ? []
      : [
          {
            key: 'status' as const,
            label: t.filters.chip(
              t.fields.status,
              statusOptions.find((option) => option.value === status)?.label ?? status,
            ),
            removeLabel: messages.common.filterMore.remove(t.fields.status),
          },
        ]),
  ];

  return (
    <>
      <div className="filter-bar erp-data-filter-row">
        <DateRangeFields
          clearable
          className="erp-wo-period-field"
          startLabel={t.filters.plannedStartDateFrom}
          endLabel={t.filters.plannedStartDateTo}
          placeholders={[
            t.filters.plannedStartDateFromPlaceholder,
            t.filters.plannedStartDateToPlaceholder,
          ]}
          from={draft.from}
          to={draft.to}
          onChange={(from, to) => setDraft((current) => ({ ...current, from, to }))}
        />
        <ItemField value={draft.item} onChange={(value) => update('item', value)} />
        <SearchInput
          label={t.fields.q}
          placeholder={t.values.searchPlaceholder}
          ref={searchRef}
          value={draft.q}
          onChange={(event) => update('q', event.target.value)}
          onSearch={search}
          clearLabel={messages.common.clear}
          containerClassName={`filter-field-sm erp-order-search ${FIT_PLACEHOLDER_CLASS}`}
        />
        <div className="filter-actions field-cell-unlabeled">
          <Button onClick={search}>{messages.common.search}</Button>
          {isChanged && (
            <Button variant="outlined" onClick={reset}>
              {messages.common.reset}
            </Button>
          )}
          <FilterMoreButton open={more.isOpen} controlsId={more.id} onToggle={more.toggle} />
        </div>
      </div>

      <div id={more.id} className="erp-wo-more" hidden={!more.isOpen}>
        <div className="filter-bar">
          <FilterSelect
            label={t.filters.statusSelect}
            options={statusOptions}
            value={draft.status}
            onChange={(value) => update('status', value)}
          />
        </div>
      </div>

      <HiddenFilterChips
        open={more.isOpen}
        chips={hiddenChips}
        onRemove={(key) => onSearch({ ...appliedFilters, [key]: DEFAULT_FILTERS[key] })}
      />
    </>
  );
};
