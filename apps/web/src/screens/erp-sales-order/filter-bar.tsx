import { Button, Checkbox, SearchInput } from '@crefle/web-ui';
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
import { PartnerSelect } from '../../patterns/partner-select';
import { Select } from '../../patterns/select';
import { DEFAULT_FILTERS, type SalesOrderFilters } from './filters';
import type { SelectOption } from './types';

const t = messages.erpSalesOrder;

type HiddenKey = 'status' | 'unassignedOnly';

export interface ErpSalesOrderFilterBarProps {
  appliedFilters: SalesOrderFilters;
  statusOptions: SelectOption[];
  onSearch: (filters: SalesOrderFilters) => void;
  onReset: () => void;
}

export const ErpSalesOrderFilterBar = ({
  appliedFilters,
  statusOptions,
  onSearch,
  onReset,
}: ErpSalesOrderFilterBarProps) => {
  const [draft, setDraft] = useState(appliedFilters);
  const searchRef = useFitPlaceholderWidth(t.values.searchPlaceholder);
  const customerId = useId();
  const statusId = useId();
  const more = useFilterMore();
  const { q, customer, status, from, to, unassignedOnly, progress } = appliedFilters;
  useEffect(
    () => setDraft((current) => ({ ...current, q, customer, status, from, to, unassignedOnly })),
    [q, customer, status, from, to, unassignedOnly],
  );

  const update = <K extends keyof SalesOrderFilters>(key: K, value: SalesOrderFilters[K]) =>
    setDraft((current) => ({ ...current, [key]: value }));
  const search = (): void => {
    onSearch({ ...draft, progress });
  };
  const reset = (): void => {
    setDraft(DEFAULT_FILTERS);
    onReset();
  };

  const isChanged = hasChangedFilters(DEFAULT_FILTERS, { ...draft, progress }, appliedFilters);
  const hiddenChips: HiddenFilterChip<HiddenKey>[] = [];
  if (status !== '') {
    hiddenChips.push({
      key: 'status',
      label: t.filters.chip(
        t.fields.status,
        statusOptions.find((option) => option.value === status)?.label ?? status,
      ),
      removeLabel: messages.common.filterMore.remove(t.fields.status),
    });
  }
  if (unassignedOnly) {
    hiddenChips.push({
      key: 'unassignedOnly',
      label: t.fields.unassignedOnly,
      removeLabel: messages.common.filterMore.remove(t.fields.unassignedOnly),
    });
  }

  return (
    <>
      <div className="filter-bar erp-data-filter-row">
        <DateRangeFields
          clearable
          className="erp-so-period-field"
          startLabel={t.filters.orderDateFrom}
          endLabel={t.filters.orderDateTo}
          placeholders={[t.filters.orderDateFromPlaceholder, t.filters.orderDateToPlaceholder]}
          from={draft.from}
          to={draft.to}
          onChange={(from, to) => setDraft((current) => ({ ...current, from, to }))}
        />
        <div className="field-cell erp-so-select-field">
          <label className="field-label" htmlFor={customerId}>
            {t.filters.customerSelect}
          </label>
          <PartnerSelect
            id={customerId}
            includeInactive
            leadingOptions={[{ value: '', label: t.filters.all }]}
            value={draft.customer}
            onChange={(value) => update('customer', value)}
          />
        </div>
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

      <div id={more.id} className="erp-so-more" hidden={!more.isOpen}>
        <div className="filter-bar">
          <div className="field-cell erp-so-select-field">
            <label className="field-label" htmlFor={statusId}>
              {t.filters.statusSelect}
            </label>
            <Select
              id={statusId}
              options={[{ value: '', label: t.filters.all }, ...statusOptions]}
              value={draft.status}
              onChange={(value) => update('status', value)}
            />
          </div>
          <div className="field-cell field-cell-unlabeled">
            <Checkbox
              checked={draft.unassignedOnly}
              onChange={(event) => update('unassignedOnly', event.target.checked)}
            >
              {t.fields.unassignedOnly}
            </Checkbox>
          </div>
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
