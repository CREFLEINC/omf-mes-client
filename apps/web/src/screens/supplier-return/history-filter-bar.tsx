import { Button, SearchInput } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useState, type ReactNode } from 'react';

import { DateRangeFields } from '../../patterns/date-range-fields';
import {
  FilterMoreButton,
  HiddenFilterChips,
  hasChangedFilters,
  useFilterMore,
} from '../../patterns/filter-more';
import { codePlaceholder } from './code-options';
import { DEFAULT_HISTORY_FILTERS, type HistoryFilters } from './history-filters';
import { SelectField } from './select-field';
import type { SelectOption } from './types';

const t = messages.supplierReturn.history;

const withAll = (options: SelectOption[]): SelectOption[] => [
  { value: '', label: messages.supplierReturn.filters.all },
  ...options,
];

export interface HistoryFilterBarProps {
  viewSwitch: ReactNode;
  refreshSlot: ReactNode;
  appliedFilters: HistoryFilters;
  supplierOptions: SelectOption[];
  warehouseOptions: SelectOption[];
  statusOptions: SelectOption[];
  warehouseName: string;
  onSearch: (filters: HistoryFilters) => void;
}

export const HistoryFilterBar = ({
  viewSwitch,
  refreshSlot,
  appliedFilters,
  supplierOptions,
  warehouseOptions,
  statusOptions,
  warehouseName,
  onSearch,
}: HistoryFilterBarProps) => {
  const more = useFilterMore();
  const [filters, setFilters] = useState<HistoryFilters>(appliedFilters);
  const appliedKey = JSON.stringify(appliedFilters);

  useEffect(() => {
    setFilters(JSON.parse(appliedKey) as HistoryFilters);
  }, [appliedKey]);

  const change = (patch: Partial<HistoryFilters>): void => {
    setFilters((prev) => ({ ...prev, ...patch }));
  };

  const search = (): void => {
    onSearch(filters);
  };

  const supplierName =
    supplierOptions.find((option) => option.value === appliedFilters.supplier)?.label ??
    appliedFilters.supplier;
  const hiddenChips = [
    {
      key: 'supplier' as const,
      label: t.filters.chipSupplier(supplierName),
      removeLabel: t.filters.chipRemoveSupplier,
    },
    {
      key: 'warehouse' as const,
      label: t.filters.chipWarehouse(warehouseName),
      removeLabel: t.filters.chipRemoveWarehouse,
    },
  ].filter((chip) => appliedFilters[chip.key] !== '');

  return (
    <>
      <div className="filter-bar">
        {viewSwitch}

        <DateRangeFields
          clearable
          startLabel={t.fields.periodFrom}
          endLabel={t.fields.periodTo}
          info={t.filters.periodNote}
          placeholder={messages.common.selectDate}
          from={filters.from}
          to={filters.to}
          onChange={(from, to) => {
            change({ from, to });
          }}
        />

        <SelectField
          label={t.fields.status}
          options={statusOptions.length === 0 ? statusOptions : withAll(statusOptions)}
          value={filters.status}
          placeholder={
            statusOptions.length === 0 ? codePlaceholder() : messages.supplierReturn.filters.all
          }
          onChange={(value) => {
            change({ status: value });
          }}
        />

        <SearchInput
          label={t.fields.q}
          value={filters.q}
          onChange={(event) => {
            change({ q: event.target.value });
          }}
          onSearch={search}
          clearLabel={messages.common.clear}
        />

        <div className="field-cell field-cell-unlabeled filter-actions-end">
          <div className="filter-actions">
            <Button onClick={search}>{messages.common.search}</Button>
            {hasChangedFilters(DEFAULT_HISTORY_FILTERS, filters, appliedFilters) && (
              <Button
                variant="outlined"
                onClick={() => {
                  setFilters(DEFAULT_HISTORY_FILTERS);
                  onSearch(DEFAULT_HISTORY_FILTERS);
                }}
              >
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
            wide
            label={t.fields.supplier}
            options={withAll(supplierOptions)}
            value={filters.supplier}
            onChange={(value) => {
              change({ supplier: value });
            }}
          />
          <SelectField
            wide
            label={t.fields.warehouse}
            options={withAll(warehouseOptions)}
            value={filters.warehouse}
            onChange={(value) => {
              change({ warehouse: value });
            }}
          />
        </div>
      </div>

      <HiddenFilterChips
        open={more.isOpen}
        chips={hiddenChips}
        onRemove={(key) => {
          onSearch({ ...appliedFilters, [key]: '' });
        }}
      />
    </>
  );
};
