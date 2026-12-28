import { Button, Checkbox, SearchInput } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useState } from 'react';

import { DateRangeFields } from '../../patterns/date-range-fields';
import {
  FilterMoreButton,
  HiddenFilterChips,
  hasChangedFilters,
  useFilterMore,
  type HiddenFilterChip,
} from '../../patterns/filter-more';

import { DEFAULT_PROGRESS_FILTERS, hasWarehouse, type ProgressFilters } from './filters';
import { SelectField } from './select-field';
import type { SelectOption } from './types';

const t = messages.documentProgress;

export interface ProgressFilterBarProps {
  appliedFilters: ProgressFilters;
  documentTypeOptions: SelectOption[];
  warehouseOptions: SelectOption[];
  statusOptions: SelectOption[];
  onSearch: (filters: ProgressFilters) => void;
  onRemoveFilter: (key: HiddenFilterKey) => void;
  onReset: () => void;
}

export type HiddenFilterKey = 'status' | 'cancellableOnly';

export const ProgressFilterBar = ({
  appliedFilters,
  documentTypeOptions,
  warehouseOptions,
  statusOptions,
  onSearch,
  onRemoveFilter,
  onReset,
}: ProgressFilterBarProps) => {
  const more = useFilterMore();
  const [filters, setFilters] = useState<ProgressFilters>(appliedFilters);

  const {
    documentType: appliedDocumentType,
    warehouseId: appliedWarehouseId,
    status: appliedStatus,
    from: appliedFrom,
    to: appliedTo,
    cancellableOnly: appliedCancellableOnly,
    q: appliedQ,
  } = appliedFilters;

  useEffect(() => {
    setFilters({
      documentType: appliedDocumentType,
      warehouseId: appliedWarehouseId,
      status: appliedStatus,
      from: appliedFrom,
      to: appliedTo,
      cancellableOnly: appliedCancellableOnly,
      q: appliedQ,
    });
  }, [
    appliedDocumentType,
    appliedWarehouseId,
    appliedStatus,
    appliedFrom,
    appliedTo,
    appliedCancellableOnly,
    appliedQ,
  ]);

  const search = (): void => {
    onSearch(filters);
  };

  const reset = (): void => {
    setFilters(DEFAULT_PROGRESS_FILTERS);
    onReset();
  };

  const statusLabel =
    statusOptions.find((option) => option.value === appliedStatus)?.label ?? appliedStatus;
  const hiddenChips: HiddenFilterChip<HiddenFilterKey>[] = [
    ...(appliedStatus === ''
      ? []
      : [
          {
            key: 'status' as const,
            label: t.filters.chipStatus(statusLabel),
            removeLabel: t.filters.chipRemoveStatus,
          },
        ]),
    ...(appliedCancellableOnly
      ? [
          {
            key: 'cancellableOnly' as const,
            label: t.fields.cancellableOnly,
            removeLabel: t.filters.chipRemoveCancellableOnly,
          },
        ]
      : []),
  ];
  const isChanged = hasChangedFilters(DEFAULT_PROGRESS_FILTERS, filters, appliedFilters);

  return (
    <>
      <div className="filter-bar">
        <SelectField
          required
          label={t.fields.documentType}
          options={documentTypeOptions}
          value={filters.documentType}
          placeholder={messages.screenPatterns.referencePicker.select(t.fields.documentType)}
          onChange={(value) => {
            setFilters((prev) => ({
              ...prev,
              documentType: value,
              warehouseId: hasWarehouse(value) ? prev.warehouseId : '',
            }));
          }}
        />

        <SelectField
          label={t.fields.warehouse}
          options={[{ value: '', label: t.filters.all }, ...warehouseOptions]}
          value={filters.warehouseId}
          placeholder={t.filters.all}
          disabled={!hasWarehouse(filters.documentType)}
          onChange={(value) => {
            setFilters((prev) => ({ ...prev, warehouseId: value }));
          }}
        />

        <DateRangeFields
          clearable
          startLabel={t.fields.periodFrom}
          endLabel={t.fields.periodTo}
          placeholder={messages.common.selectDate}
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
          onChange={(event) => {
            setFilters((prev) => ({ ...prev, q: event.target.value }));
          }}
          onSearch={search}
          clearLabel={messages.common.clear}
        />

        <div className="field-cell field-cell-unlabeled filter-actions-end">
          <div className="filter-actions">
            <Button onClick={search}>{messages.common.search}</Button>
            {isChanged && (
              <Button variant="outlined" onClick={reset}>
                {messages.common.reset}
              </Button>
            )}
            <FilterMoreButton open={more.isOpen} controlsId={more.id} onToggle={more.toggle} />
          </div>
        </div>
      </div>

      <div id={more.id} hidden={!more.isOpen}>
        <div className="filter-bar">
          <SelectField
            label={t.fields.status}
            options={[{ value: '', label: t.filters.all }, ...statusOptions]}
            value={filters.status}
            placeholder={t.filters.all}
            onChange={(value) => {
              setFilters((prev) => ({ ...prev, status: value }));
            }}
          />

          <div className="field-cell field-cell-unlabeled">
            <Checkbox
              checked={filters.cancellableOnly}
              onChange={(event) => {
                setFilters((prev) => ({ ...prev, cancellableOnly: event.target.checked }));
              }}
            >
              {t.fields.cancellableOnly}
            </Checkbox>
          </div>
        </div>
      </div>

      <HiddenFilterChips open={more.isOpen} chips={hiddenChips} onRemove={onRemoveFilter} />
    </>
  );
};
