import { Button, Checkbox, SearchInput } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useState, type ReactNode } from 'react';

import { hasChangedFilters } from '../../patterns/filter-more';
import {
  FIT_PLACEHOLDER_CLASS,
  useFitPlaceholderWidth,
} from '../../patterns/fit-placeholder-width';
import { codePlaceholder } from './code-options';
import { DEFAULT_FILTERS } from './filters';
import { SelectField } from './select-field';
import type { RouteFilters, SelectOption } from './types';

const t = messages.approvalRoute;

export interface RouteFilterBarProps {
  appliedFilters: RouteFilters;
  approvalTypeOptions: SelectOption[];
  businessUnitOptions: SelectOption[];
  onSearch: (filters: RouteFilters) => void;
  onReset: () => void;
  actions?: ReactNode;
}

export const RouteFilterBar = ({
  appliedFilters,
  approvalTypeOptions,
  businessUnitOptions,
  onSearch,
  onReset,
  actions,
}: RouteFilterBarProps) => {
  const [filters, setFilters] = useState<RouteFilters>(appliedFilters);

  const {
    approvalTypeCode: appliedType,
    businessUnitId: appliedBusinessUnit,
    includeInactive: appliedIncludeInactive,
    q: appliedQ,
  } = appliedFilters;

  useEffect(() => {
    setFilters({
      approvalTypeCode: appliedType,
      businessUnitId: appliedBusinessUnit,
      includeInactive: appliedIncludeInactive,
      q: appliedQ,
    });
  }, [appliedType, appliedBusinessUnit, appliedIncludeInactive, appliedQ]);

  const search = (): void => {
    onSearch(filters);
  };

  const reset = (): void => {
    setFilters(DEFAULT_FILTERS);
    onReset();
  };

  const withAll = (options: SelectOption[]): SelectOption[] => [
    { value: '', label: t.filters.all },
    ...options,
  ];

  const typeOptions = approvalTypeOptions.length === 0 ? [] : withAll(approvalTypeOptions);

  const searchRef = useFitPlaceholderWidth(t.filters.qPlaceholder);

  const isChanged = hasChangedFilters(DEFAULT_FILTERS, filters, appliedFilters);

  return (
    <div className="filter-bar approval-route-filter">
      <SelectField
        label={t.filters.approvalTypeSelect}
        searchable={false}
        options={typeOptions}
        value={filters.approvalTypeCode}
        placeholder={approvalTypeOptions.length === 0 ? codePlaceholder() : t.filters.all}
        onChange={(value) => {
          setFilters((prev) => ({ ...prev, approvalTypeCode: value }));
        }}
      />

      <SelectField
        className="approval-route-business-unit"
        label={t.filters.businessUnitSelect}
        options={withAll(businessUnitOptions)}
        value={filters.businessUnitId}
        onChange={(value) => {
          setFilters((prev) => ({ ...prev, businessUnitId: value }));
        }}
      />

      <SearchInput
        containerClassName={FIT_PLACEHOLDER_CLASS}
        label={t.fields.q}
        placeholder={t.filters.qPlaceholder}
        ref={searchRef}
        value={filters.q}
        onChange={(event) => {
          setFilters((prev) => ({ ...prev, q: event.target.value }));
        }}
        onSearch={search}
        clearLabel={messages.common.clear}
      />

      <div className="field-cell field-cell-unlabeled">
        <Checkbox
          checked={filters.includeInactive}
          onChange={(event) => {
            const { checked } = event.target;
            setFilters((prev) => ({ ...prev, includeInactive: checked }));
          }}
        >
          {messages.common.includeInactive}
        </Checkbox>
      </div>

      <div className="field-cell field-cell-unlabeled">
        <div className="filter-actions">
          <Button onClick={search}>{messages.common.search}</Button>
          {isChanged && (
            <Button variant="outlined" onClick={reset}>
              {messages.common.reset}
            </Button>
          )}
          {actions !== undefined && (
            <>
              <span className="inspection-standard-filter-divider" aria-hidden />
              {actions}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
