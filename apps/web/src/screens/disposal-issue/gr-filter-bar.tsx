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
  DEFAULT_FILTERS,
  toFilterChips,
  type FilterChipNames,
  type ReceiptFilters,
  type RemovableChipKey,
} from './filters';
import { SelectField } from './select-field';
import type { SelectOption } from './types';

const t = messages.disposalIssue;

export interface GrFilterBarProps {
  viewSwitch?: ReactNode;
  appliedFilters: ReceiptFilters;
  warehouseOptions: SelectOption[];
  receiptTypeOptions: SelectOption[];
  statusOptions: SelectOption[];
  chipNames: FilterChipNames;
  isLocked?: boolean;
  onSearch: (filters: ReceiptFilters) => void;
  onRemoveFilter: (key: RemovableChipKey) => void;
  onReset: () => void;
  refreshSlot?: ReactNode;
}

export const GrFilterBar = ({
  viewSwitch,
  appliedFilters,
  warehouseOptions,
  receiptTypeOptions,
  statusOptions,
  chipNames,
  isLocked = false,
  onSearch,
  onRemoveFilter,
  onReset,
  refreshSlot,
}: GrFilterBarProps) => {
  const more = useFilterMore();
  const [filters, setFilters] = useState<ReceiptFilters>(appliedFilters);

  const {
    warehouse: appliedWarehouse,
    from: appliedFrom,
    to: appliedTo,
    receiptType: appliedReceiptType,
    status: appliedStatus,
    q: appliedQ,
  } = appliedFilters;

  useEffect(() => {
    setFilters({
      warehouse: appliedWarehouse,
      from: appliedFrom,
      to: appliedTo,
      receiptType: appliedReceiptType,
      status: appliedStatus,
      q: appliedQ,
    });
  }, [appliedWarehouse, appliedFrom, appliedTo, appliedReceiptType, appliedStatus, appliedQ]);

  const search = (): void => {
    onSearch(filters);
  };

  const reset = (): void => {
    setFilters(DEFAULT_FILTERS);
    onReset();
  };

  const isWarehouseShown =
    appliedFilters.warehouse === '' ||
    warehouseOptions.some((option) => option.value === appliedFilters.warehouse);
  const isHidden = (key: RemovableChipKey): boolean =>
    key === 'warehouse'
      ? !isWarehouseShown
      : !more.isOpen && (key === 'receiptType' || key === 'status');
  const nameOf = (options: readonly SelectOption[], code: string): string =>
    options.find((option) => option.value === code)?.label ?? code;
  const hiddenChips = toFilterChips(
    {
      ...appliedFilters,
      receiptType: nameOf(receiptTypeOptions, appliedFilters.receiptType),
      status: nameOf(statusOptions, appliedFilters.status),
    },
    chipNames,
  ).flatMap((chip): HiddenFilterChip<RemovableChipKey>[] =>
    chip.removeLabel !== null && isHidden(chip.key)
      ? [{ key: chip.key, label: chip.label, removeLabel: chip.removeLabel }]
      : [],
  );
  const isChanged = hasChangedFilters(DEFAULT_FILTERS, filters, appliedFilters);

  const withAll = (options: SelectOption[]): SelectOption[] => [
    { value: '', label: t.filters.all },
    ...options,
  ];

  const codeOptions = (options: SelectOption[]): SelectOption[] =>
    options.length === 0 ? options : withAll(options);

  return (
    <>
      <div className="filter-bar">
        {viewSwitch}
        <SelectField
          wide
          label={t.fields.warehouse}
          options={withAll(warehouseOptions)}
          value={filters.warehouse}
          disabled={isLocked}
          onChange={(value) => {
            setFilters((prev) => ({ ...prev, warehouse: value }));
          }}
        />

        <DateRangeFields
          clearable
          startLabel={t.fields.periodFrom}
          endLabel={t.fields.periodTo}
          info={t.filters.periodNote}
          placeholder={messages.common.selectDate}
          disabled={isLocked}
          from={filters.from}
          to={filters.to}
          onChange={(from, to) => {
            setFilters((prev) => ({ ...prev, from, to }));
          }}
        />

        <SearchInput
          label={t.fields.q}
          placeholder={t.filters.qPlaceholder}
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
            label={t.fields.receiptType}
            options={codeOptions(receiptTypeOptions)}
            value={filters.receiptType}
            placeholder={receiptTypeOptions.length === 0 ? codePlaceholder() : t.filters.all}
            disabled={isLocked}
            onChange={(value) => {
              setFilters((prev) => ({ ...prev, receiptType: value }));
            }}
          />

          <SelectField
            label={t.fields.status}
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
