import { Button, Icon, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useState } from 'react';

import {
  FIT_PLACEHOLDER_CLASS,
  useFitPlaceholderWidth,
} from '../../patterns/fit-placeholder-width';
import { DateRangeFields } from '../../patterns/date-range-fields';
import { hasChangedFilters } from '../../patterns/filter-more';

import { codePlaceholder } from './code-options';
import { EMPTY_FILTERS } from './filters';
import { SelectField } from './select-field';
import type { InboxFilters, SelectOption } from './types';

const t = messages.approvalInbox;

export interface RequestFilterBarProps {
  appliedFilters: InboxFilters;
  approvalTypeOptions: SelectOption[];
  onSearch: (filters: InboxFilters) => void;
  onReset: () => void;
}

export const RequestFilterBar = ({
  appliedFilters,
  approvalTypeOptions,
  onSearch,
  onReset,
}: RequestFilterBarProps) => {
  const [filters, setFilters] = useState<InboxFilters>(appliedFilters);
  const fitSearchRef = useFitPlaceholderWidth(t.fields.qPlaceholder);

  const {
    approvalTypeCode: appliedType,
    statusCode: appliedStatus,
    from: appliedFrom,
    to: appliedTo,
    q: appliedQ,
  } = appliedFilters;

  useEffect(() => {
    setFilters({
      approvalTypeCode: appliedType,
      statusCode: appliedStatus,
      from: appliedFrom,
      to: appliedTo,
      q: appliedQ,
    });
  }, [appliedType, appliedStatus, appliedFrom, appliedTo, appliedQ]);

  const search = (): void => {
    onSearch(filters);
  };

  const reset = (): void => {
    setFilters({ ...EMPTY_FILTERS, statusCode: appliedFilters.statusCode });
    onReset();
  };

  const withAll = (options: SelectOption[]): SelectOption[] => [
    { value: '', label: t.filters.all },
    ...options,
  ];

  const optionsOf = (options: SelectOption[]): SelectOption[] =>
    options.length === 0 ? [] : withAll(options);

  const placeholderOf = (options: SelectOption[]): string =>
    options.length === 0 ? codePlaceholder() : t.filters.all;

  const isChanged = hasChangedFilters(
    { ...EMPTY_FILTERS, statusCode: appliedFilters.statusCode },
    filters,
    appliedFilters,
  );

  return (
    <>
      <div className="filter-bar approval-inbox-filter">
        <DateRangeFields
          clearable
          startLabel={t.fields.periodFrom}
          endLabel={t.fields.periodTo}
          placeholder={t.fields.datePlaceholder}
          from={filters.from}
          to={filters.to}
          onChange={(from, to) => {
            setFilters((prev) => ({ ...prev, from, to }));
          }}
        />

        <SelectField
          label={t.fields.approvalTypeFilter}
          options={optionsOf(approvalTypeOptions)}
          value={filters.approvalTypeCode}
          placeholder={placeholderOf(approvalTypeOptions)}
          onChange={(value) => {
            setFilters((prev) => ({ ...prev, approvalTypeCode: value }));
          }}
        />

        <TextField
          leadingIcon={<Icon name="search" size={18} />}
          containerClassName={FIT_PLACEHOLDER_CLASS}
          ref={fitSearchRef}
          label={t.fields.q}
          placeholder={t.fields.qPlaceholder}
          value={filters.q}
          onChange={(event) => {
            setFilters((prev) => ({ ...prev, q: event.target.value }));
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
              event.preventDefault();
              onSearch({ ...filters, q: event.currentTarget.value });
            }
          }}
        />

        <div className="field-cell field-cell-unlabeled approval-inbox-filter-actions approval-inbox-filter-more">
          <div className="filter-actions">
            <Button onClick={search}>{messages.common.search}</Button>
            {isChanged && (
              <Button variant="outlined" onClick={reset}>
                {messages.common.reset}
              </Button>
            )}
          </div>
        </div>
      </div>
    </>
  );
};
