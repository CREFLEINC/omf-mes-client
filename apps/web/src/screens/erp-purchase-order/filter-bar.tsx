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
import { PartnerSelect } from '../../patterns/partner-select';
import { Select } from '../../patterns/select';
import { DEFAULT_FILTERS, type PurchaseOrderFilters } from './filters';
import type { SelectOption } from './types';

const t = messages.erpPurchaseOrder;

interface FilterSelectProps {
  label: string;
  options: SelectOption[];
  value: string;
  onChange: (value: string) => void;
  className?: string;
  partners?: boolean;
  searchable?: boolean;
}

const FilterSelect = ({
  label,
  options,
  value,
  onChange,
  className,
  partners = false,
  searchable = false,
}: FilterSelectProps) => {
  const id = useId();
  return (
    <div className={className === undefined ? 'field-cell' : `field-cell ${className}`}>
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      {partners ? (
        <PartnerSelect
          id={id}
          includeInactive
          leadingOptions={[{ value: '', label: t.filters.all }]}
          value={value}
          onChange={onChange}
        />
      ) : (
        <Select
          id={id}
          searchable={searchable}
          options={[{ value: '', label: t.filters.all }, ...options]}
          value={value}
          onChange={onChange}
        />
      )}
    </div>
  );
};

type HiddenKey = 'plant' | 'status' | 'orderType';

const optionLabel = (options: SelectOption[], value: string): string =>
  options.find((option) => option.value === value)?.label ?? value;

export interface ErpPurchaseOrderFilterBarProps {
  appliedFilters: PurchaseOrderFilters;
  plantOptions: SelectOption[];
  statusOptions: SelectOption[];
  orderTypeOptions: SelectOption[];
  onSearch: (filters: PurchaseOrderFilters) => void;
  onReset: () => void;
}

export const ErpPurchaseOrderFilterBar = ({
  appliedFilters,
  plantOptions,
  statusOptions,
  orderTypeOptions,
  onSearch,
  onReset,
}: ErpPurchaseOrderFilterBarProps) => {
  const [draft, setDraft] = useState(appliedFilters);
  const searchRef = useFitPlaceholderWidth(t.values.searchPlaceholder);
  const more = useFilterMore();
  const { q, supplier, plant, status, orderType, from, to, progress } = appliedFilters;
  useEffect(
    () => setDraft((current) => ({ ...current, q, supplier, plant, status, orderType, from, to })),
    [q, supplier, plant, status, orderType, from, to],
  );

  const update = <K extends keyof PurchaseOrderFilters>(key: K, value: PurchaseOrderFilters[K]) =>
    setDraft((current) => ({ ...current, [key]: value }));
  const search = (): void => {
    onSearch({ ...draft, progress });
  };
  const reset = (): void => {
    setDraft(DEFAULT_FILTERS);
    onReset();
  };

  const isChanged = hasChangedFilters(DEFAULT_FILTERS, { ...draft, progress }, appliedFilters);
  const codeChips: HiddenFilterChip<HiddenKey>[] = (
    [
      ['plant', t.fields.plant, plantOptions],
      ['status', t.fields.status, statusOptions],
      ['orderType', t.fields.orderType, orderTypeOptions],
    ] as const
  )
    .filter(([key]) => appliedFilters[key] !== '')
    .map(([key, label, options]) => ({
      key,
      label: t.filters.chip(label, optionLabel(options, appliedFilters[key])),
      removeLabel: messages.common.filterMore.remove(label),
    }));
  const hiddenChips = codeChips;

  return (
    <>
      <div className="filter-bar erp-data-filter-row">
        <DateRangeFields
          clearable
          className="erp-po-period-field"
          startLabel={t.filters.orderDateFrom}
          endLabel={t.filters.orderDateTo}
          placeholders={[t.filters.orderDateFromPlaceholder, t.filters.orderDateToPlaceholder]}
          from={draft.from}
          to={draft.to}
          onChange={(from, to) => setDraft((current) => ({ ...current, from, to }))}
        />
        <FilterSelect
          partners
          label={t.filters.supplierSelect}
          className="erp-po-supplier-field"
          options={[]}
          value={draft.supplier}
          onChange={(value) => update('supplier', value)}
        />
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

      <div id={more.id} className="erp-po-more" hidden={!more.isOpen}>
        <div className="filter-bar">
          <FilterSelect
            searchable
            label={t.filters.plantSelect}
            className="erp-po-supplier-field"
            options={plantOptions}
            value={draft.plant}
            onChange={(value) => update('plant', value)}
          />
          <FilterSelect
            label={t.filters.statusSelect}
            className="erp-po-supplier-field"
            options={statusOptions}
            value={draft.status}
            onChange={(value) => update('status', value)}
          />
          <FilterSelect
            label={t.filters.orderTypeSelect}
            className="erp-po-supplier-field"
            options={orderTypeOptions}
            value={draft.orderType}
            onChange={(value) => update('orderType', value)}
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
