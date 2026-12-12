import { Button, Checkbox } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useState } from 'react';

import { DateRangeFields } from '../../patterns/date-range-fields';
import { HiddenFilterChips, hasChangedFilters } from '../../patterns/filter-more';
import { EMPTY_FILTERS, type FilterChip, type SourceFilters } from './filters';
import { SelectField } from './select-field';
import type { SelectOption } from './types';

const t = messages.shipmentRequestCreate;

const toFilterChips = (filters: SourceFilters, customerName: string): FilterChip[] => {
  const chips: FilterChip[] = [];

  if (filters.customer !== '') {
    chips.push({
      key: 'customer',
      label: t.filters.chipCustomer(customerName),
      removeLabel: t.filters.chipRemoveCustomer,
    });
  }

  if (filters.orderDateFrom !== '' || filters.orderDateTo !== '') {
    chips.push({
      key: 'period',
      label: t.filters.chipPeriod(filters.orderDateFrom, filters.orderDateTo),
      removeLabel: t.filters.chipRemovePeriod,
    });
  }

  if (filters.unassignedOnly) {
    chips.push({
      key: 'unassignedOnly',
      label: t.filters.chipUnassignedOnly,
      removeLabel: t.filters.chipRemoveUnassignedOnly,
    });
  }

  return chips;
};

export interface SourceFilterBarProps {
  appliedFilters: SourceFilters;
  customerOptions: SelectOption[];
  customerName: string;
  onSearch: (filters: SourceFilters) => void;
  onRemoveFilter: (key: FilterChip['key']) => void;
  onReset: () => void;
  onStartStandalone: () => void;
}

export const SourceFilterBar = ({
  appliedFilters,
  customerOptions,
  customerName,
  onSearch,
  onRemoveFilter,
  onReset,
  onStartStandalone,
}: SourceFilterBarProps) => {
  const [filters, setFilters] = useState<SourceFilters>(appliedFilters);

  const {
    customer: appliedCustomer,
    orderDateFrom: appliedFrom,
    orderDateTo: appliedTo,
    unassignedOnly: appliedUnassignedOnly,
    includeCancelled: appliedIncludeCancelled,
  } = appliedFilters;

  useEffect(() => {
    setFilters({
      customer: appliedCustomer,
      orderDateFrom: appliedFrom,
      orderDateTo: appliedTo,
      unassignedOnly: appliedUnassignedOnly,
      includeCancelled: appliedIncludeCancelled,
    });
  }, [appliedCustomer, appliedFrom, appliedTo, appliedUnassignedOnly, appliedIncludeCancelled]);

  const withAll = (options: readonly SelectOption[]): SelectOption[] => [
    { value: '', label: t.filters.all },
    ...options,
  ];

  const hiddenChips = toFilterChips(appliedFilters, customerName).filter(
    (chip) => chip.key === 'period' && appliedFilters.orderDateFrom === '',
  );

  const reset = (): void => {
    setFilters(EMPTY_FILTERS);
    onReset();
  };

  return (
    <>
      <div className="filter-bar">
        <SelectField
          wide
          fitValue
          label={t.filters.customer}
          placeholder={messages.shipmentRequestCreate.fields.customerPlaceholder}
          options={withAll(customerOptions)}
          value={filters.customer}
          onChange={(value) => {
            setFilters((prev) => ({ ...prev, customer: value }));
          }}
        />

        <DateRangeFields
          clearable
          startLabel={t.filters.periodFrom}
          endLabel={t.filters.periodTo}
          placeholder={messages.common.selectDate}
          from={filters.orderDateFrom}
          to={filters.orderDateTo}
          onChange={(from, to) => {
            setFilters((prev) => ({ ...prev, orderDateFrom: from, orderDateTo: to }));
          }}
        />

        <div className="field-cell field-cell-unlabeled">
          <Checkbox
            checked={filters.unassignedOnly}
            onChange={(event) => {
              setFilters((prev) => ({ ...prev, unassignedOnly: event.target.checked }));
            }}
          >
            {t.filters.unassignedOnly}
          </Checkbox>
        </div>

        <div className="field-cell field-cell-unlabeled">
          <Checkbox
            checked={filters.includeCancelled}
            onChange={(event) => {
              setFilters((prev) => ({ ...prev, includeCancelled: event.target.checked }));
            }}
          >
            {t.filters.includeCancelled}
          </Checkbox>
        </div>

        <div className="field-cell field-cell-unlabeled filter-actions-end">
          <div className="filter-actions">
            <Button
              onClick={() => {
                onSearch(filters);
              }}
            >
              {t.filters.search}
            </Button>
            {hasChangedFilters(EMPTY_FILTERS, filters, appliedFilters) && (
              <Button variant="outlined" onClick={reset}>
                {t.filters.reset}
              </Button>
            )}
            <span className="inspection-standard-filter-divider" aria-hidden />
            <Button onClick={onStartStandalone}>{t.actions.startStandalone}</Button>
          </div>
        </div>
      </div>

      <HiddenFilterChips open={false} chips={hiddenChips} onRemove={onRemoveFilter} />
    </>
  );
};
