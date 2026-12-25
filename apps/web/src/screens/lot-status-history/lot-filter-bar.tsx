import { Button, Checkbox, SearchInput } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useState } from 'react';

import { DatePicker } from '../../patterns/date-picker';
import {
  FilterMoreButton,
  HiddenFilterChips,
  hasChangedFilters,
  useFilterMore,
  type HiddenFilterChip,
} from '../../patterns/filter-more';
import { selectableLookupOptions } from '../../patterns/lookup-display';
import { PagedSelect, Select } from '../../patterns/select';
import {
  ALL_LOT_TYPES,
  EMPTY_LOT_FILTERS,
  isWipRemainingOnly,
  toInboundLotRef,
  WIP_LOT_TYPE,
  type LotFilters,
} from './filters';
import { FilterRefreshSlot } from '../../patterns/filter-refresh';
import { ItemFilterField } from './item-filter-field';
import { useLocationReferenceOptions } from './reference-options';
import { validateChangedPeriod } from './request-queries';

const t = messages.lotStatusHistory;

export interface FilterOption {
  value: string;
  label: string;
}

export interface LotFilterBarProps {
  appliedFilters: LotFilters;
  lotTypeOptions: readonly FilterOption[];
  statusOptions: readonly FilterOption[];
  warehouseOptions: readonly FilterOption[];
  onSearch: (filters: LotFilters) => void;
  onReset: () => void;
}

interface SelectFieldProps {
  label: string;
  options: readonly FilterOption[];
  value: string;
  note?: string;
  className: string;
  disabled?: boolean;
  placeholder?: string;
  searchable?: boolean;
  onChange: (value: string) => void;
}

const useListboxWidthOfTrigger = (id: string): void => {
  useEffect(() => {
    const trigger = document.getElementById(id);
    if (trigger === null) return;
    let waiting: MutationObserver | null = null;
    const stopWaiting = (): void => {
      waiting?.disconnect();
      waiting = null;
    };
    const apply = (): boolean => {
      const listbox = document.getElementById(`${id}-listbox`);
      if (listbox === null) return false;
      const box = trigger.getBoundingClientRect();
      const width = `${String(box.width)}px`;
      listbox.classList.add('lot-status-fit-listbox');
      listbox.style.width = width;
      listbox.style.minWidth = width;
      listbox.style.maxWidth = width;
      const shift = box.left - listbox.getBoundingClientRect().left;
      if (shift !== 0)
        listbox.style.left = `${String(parseFloat(listbox.style.left || '0') + shift)}px`;
      return true;
    };
    const fit = (): void => {
      stopWaiting();
      if (trigger.getAttribute('aria-expanded') !== 'true' || apply()) return;
      waiting = new MutationObserver(() => {
        if (apply()) stopWaiting();
      });
      waiting.observe(document.body, { childList: true, subtree: true });
    };
    const observer = new MutationObserver(fit);
    observer.observe(trigger, { attributes: true, attributeFilter: ['aria-expanded'] });
    return () => {
      observer.disconnect();
      stopWaiting();
    };
  }, [id]);
};

const SelectField = ({
  label,
  options,
  value,
  note,
  className,
  disabled = false,
  placeholder,
  searchable = false,
  onChange,
}: SelectFieldProps) => {
  const id = useId();
  const noteId = `${id}-note`;
  useListboxWidthOfTrigger(id);

  return (
    <div className={`field-cell ${className}`}>
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      <Select
        id={id}
        options={[...options]}
        value={value}
        placeholder={placeholder}
        disabled={disabled}
        searchable={searchable}
        onChange={onChange}
        aria-describedby={note === undefined ? undefined : noteId}
      />
      {note !== undefined && (
        <span id={noteId} className="field-note">
          {note}
        </span>
      )}
    </div>
  );
};

const withAll = (options: readonly FilterOption[]): FilterOption[] => [
  { value: '', label: t.values.all },
  ...options,
];

const toIdentifier = (value: string): number | null => (value === '' ? null : Number(value));

const comparable = (filters: LotFilters): LotFilters => ({
  ...filters,
  lotType: filters.lotType === '' ? ALL_LOT_TYPES : filters.lotType,
  inboundLot: filters.inboundLot ?? '',
  changedFrom: filters.changedFrom ?? '',
  changedTo: filters.changedTo ?? '',
  wipRemainingOnly: filters.lotType !== WIP_LOT_TYPE || isWipRemainingOnly(filters),
});

type ChipKey = 'warehouse' | 'location' | 'inboundLot' | 'changed';

const chipOf = (key: ChipKey, label: string, value: string): HiddenFilterChip<ChipKey> => ({
  key,
  label: `${label}: ${value}`,
  removeLabel: messages.common.filterMore.remove(label),
});

export const LotFilterBar = ({
  appliedFilters,
  lotTypeOptions,
  statusOptions,
  warehouseOptions,
  onSearch,
  onReset,
}: LotFilterBarProps) => {
  const [filters, setFilters] = useState<LotFilters>(appliedFilters);

  const {
    lotType: appliedLotType,
    q: appliedQ,
    item: appliedItem,
    status: appliedStatus,
    warehouse: appliedWarehouse,
    location: appliedLocation,
    sort: appliedSort,
    inboundLot: appliedInboundLot = '',
    changedFrom: appliedChangedFrom = '',
    changedTo: appliedChangedTo = '',
  } = appliedFilters;
  const appliedWipRemainingOnly = isWipRemainingOnly(appliedFilters);

  useEffect(() => {
    setFilters({
      lotType: appliedLotType,
      q: appliedQ,
      item: appliedItem,
      status: appliedStatus,
      warehouse: appliedWarehouse,
      location: appliedLocation,
      sort: appliedSort,
      inboundLot: appliedInboundLot,
      changedFrom: appliedChangedFrom,
      changedTo: appliedChangedTo,
      ...(appliedWipRemainingOnly ? {} : { wipRemainingOnly: false }),
    });
  }, [
    appliedLotType,
    appliedQ,
    appliedItem,
    appliedStatus,
    appliedWarehouse,
    appliedLocation,
    appliedSort,
    appliedInboundLot,
    appliedChangedFrom,
    appliedChangedTo,
    appliedWipRemainingOnly,
  ]);

  const more = useFilterMore();

  const locations = useLocationReferenceOptions(toIdentifier(filters.warehouse));
  const locationOptions = selectableLookupOptions(
    {
      entries: locations.data?.entries ?? [],
      isError: locations.isError,
      isLoading: locations.isPending,
    },
    filters.location,
  );
  const warehouseFieldId = useId();
  const isLocationLocked = filters.warehouse === '';

  const appliedLocations = useLocationReferenceOptions(toIdentifier(appliedWarehouse));
  const referenceText = messages.common.reference;
  const labelIn = (options: readonly FilterOption[], value: string, isLoading: boolean): string =>
    options.find((option) => option.value === value)?.label ??
    (isLoading ? referenceText.loading : referenceText.unknown);
  const inboundLot = toInboundLotRef(appliedInboundLot);
  const fieldChips: HiddenFilterChip<ChipKey>[] = [
    ...(appliedWarehouse === ''
      ? []
      : [
          chipOf(
            'warehouse',
            t.lotFilter.fields.warehouse,
            labelIn(warehouseOptions, appliedWarehouse, warehouseOptions.length === 0),
          ),
        ]),
    ...(appliedLocation === ''
      ? []
      : [
          chipOf(
            'location',
            t.lotFilter.fields.location,
            labelIn(
              appliedLocations.data?.entries ?? [],
              appliedLocation,
              appliedLocations.isPending,
            ),
          ),
        ]),
    ...(appliedChangedFrom === '' && appliedChangedTo === ''
      ? []
      : [
          chipOf(
            'changed',
            t.lotFilter.fields.changed,
            `${appliedChangedFrom} ~ ${appliedChangedTo}`,
          ),
        ]),
  ];
  const noFieldChips: HiddenFilterChip<ChipKey>[] =
    inboundLot === null
      ? []
      : [
          {
            key: 'inboundLot',
            label: t.lotFilter.inboundLotChip(inboundLot.inboundLotNo),
            removeLabel: t.lotFilter.inboundLotChipRemove,
          },
        ];
  const removeChip = (key: ChipKey): void =>
    onSearch(
      key === 'warehouse'
        ? { ...appliedFilters, warehouse: '', location: '' }
        : key === 'changed'
          ? { ...appliedFilters, changedFrom: '', changedTo: '' }
          : { ...appliedFilters, [key]: '' },
    );

  const isChanged = hasChangedFilters(
    comparable(EMPTY_LOT_FILTERS),
    comparable(filters),
    comparable(appliedFilters),
  );
  const reset = (): void => {
    setFilters(EMPTY_LOT_FILTERS);
    onReset();
  };

  const changedFromId = useId();
  const changedToId = useId();
  const periodReasonId = useId();
  const periodError = validateChangedPeriod(filters);
  const periodReason =
    periodError === 'missing'
      ? t.lotFilter.changedPeriod.missing
      : periodError === 'invalid'
        ? t.lotFilter.changedPeriod.invalid
        : periodError === 'reversed'
          ? t.lotFilter.changedPeriod.reversed
          : null;

  const lotType = filters.lotType === '' ? ALL_LOT_TYPES : filters.lotType;
  const search = (): void => {
    if (periodError !== null) return;
    onSearch({ ...filters, lotType, location: filters.warehouse === '' ? '' : filters.location });
  };

  return (
    <>
      <div className="filter-bar lot-status-filter">
        <SelectField
          className="lot-status-filter-status"
          label={t.lotFilter.labels.status}
          options={withAll(statusOptions)}
          value={filters.status}
          onChange={(status) => setFilters((current) => ({ ...current, status }))}
        />
        <SelectField
          className="lot-status-filter-lot-type"
          label={t.lotFilter.labels.lotType}
          options={[{ value: ALL_LOT_TYPES, label: t.values.all }, ...lotTypeOptions]}
          value={lotType}
          onChange={(lotType) => setFilters((current) => ({ ...current, lotType }))}
        />
        <SearchInput
          containerClassName="lot-status-filter-lot-no"
          label={t.lotFilter.lotScanLabel}
          placeholder={t.lotFilter.lotNoScanPlaceholder}
          value={filters.q}
          onChange={(event) => setFilters((current) => ({ ...current, q: event.target.value }))}
          onSearch={() => search()}
          clearLabel={messages.common.clear}
        />
        <ItemFilterField
          value={filters.item}
          onChange={(item) => setFilters((current) => ({ ...current, item }))}
        />
        {lotType === WIP_LOT_TYPE && (
          <div className="field-cell-unlabeled lot-status-filter-wip-remaining">
            <Checkbox
              checked={isWipRemainingOnly(filters)}
              onChange={(event) => {
                const checked = event.target.checked;
                setFilters((current) => ({ ...current, wipRemainingOnly: checked }));
              }}
            >
              {t.lotFilter.wipRemainingOnly}
            </Checkbox>
          </div>
        )}
        <div className="filter-actions field-cell-unlabeled lot-status-filter-actions">
          <Button
            variant="filled"
            disabled={periodError !== null}
            aria-describedby={periodReason === null ? undefined : periodReasonId}
            onClick={search}
          >
            {t.actions.search}
          </Button>
          {isChanged && (
            <Button variant="outlined" onClick={reset}>
              {t.actions.reset}
            </Button>
          )}
          <FilterMoreButton open={more.isOpen} controlsId={more.id} onToggle={more.toggle} />
          <FilterRefreshSlot />
        </div>
      </div>
      <div id={more.id} hidden={!more.isOpen}>
        <div className="filter-bar lot-status-filter">
          <div className="field-cell lot-status-filter-place search-select-cell">
            <label className="field-label" htmlFor={warehouseFieldId}>
              {t.lotFilter.labels.warehouse}
            </label>
            <PagedSelect
              id={warehouseFieldId}
              queryKey={['lot-status-history', 'warehouse-select', warehouseOptions]}
              fetchPage={(q) => {
                const keyword = q.toLowerCase();
                const options = warehouseOptions
                  .filter((option) => option.label.toLowerCase().includes(keyword))
                  .map((option) => ({ value: option.value, label: option.label }));
                return Promise.resolve({ options, total: options.length });
              }}
              selectedOption={
                warehouseOptions.find((option) => option.value === filters.warehouse) ?? null
              }
              leadingOptions={[{ value: '', label: t.values.all }]}
              value={filters.warehouse}
              placeholder={t.values.all}
              onChange={(warehouse) =>
                setFilters((current) =>
                  warehouse === ''
                    ? { ...current, warehouse: '', location: '' }
                    : {
                        ...current,
                        warehouse,
                        location: warehouse === current.warehouse ? current.location : '',
                      },
                )
              }
            />
          </div>
          <SelectField
            className="lot-status-filter-place lot-status-filter-location"
            label={t.lotFilter.labels.location}
            options={isLocationLocked ? [] : withAll(locationOptions)}
            placeholder={t.lotFilter.notes.locationNeedsWarehouse}
            value={filters.location}
            disabled={isLocationLocked}
            searchable
            onChange={(location) => setFilters((current) => ({ ...current, location }))}
          />
          <div className="field-cell lot-status-date-cell">
            <label className="field-label" htmlFor={changedFromId}>
              {t.lotFilter.labels.changedFrom}
            </label>
            <DatePicker
              id={changedFromId}
              className="lot-status-date-field"
              placeholder={t.lotFilter.changedPeriod.fromPlaceholder}
              invalid={(filters.changedFrom ?? '') === '' && (filters.changedTo ?? '') !== ''}
              value={(filters.changedFrom ?? '') === '' ? null : (filters.changedFrom ?? null)}
              onChange={(changedFrom) =>
                setFilters((current) => ({ ...current, changedFrom: changedFrom ?? '' }))
              }
            />
          </div>
          <div className="field-cell lot-status-date-cell">
            <label className="field-label" htmlFor={changedToId}>
              {t.lotFilter.labels.changedTo}
            </label>
            <DatePicker
              id={changedToId}
              className="lot-status-date-field"
              placeholder={t.lotFilter.changedPeriod.toPlaceholder}
              invalid={
                ((filters.changedTo ?? '') === '' && (filters.changedFrom ?? '') !== '') ||
                periodError === 'invalid' ||
                periodError === 'reversed'
              }
              value={(filters.changedTo ?? '') === '' ? null : (filters.changedTo ?? null)}
              onChange={(changedTo) =>
                setFilters((current) => ({ ...current, changedTo: changedTo ?? '' }))
              }
              aria-describedby={periodReason === null ? undefined : periodReasonId}
            />
            {periodReason !== null && (
              <span id={periodReasonId} className="field-error" role="alert">
                {periodReason}
              </span>
            )}
          </div>
        </div>
      </div>
      <HiddenFilterChips
        open={false}
        chips={more.isOpen ? noFieldChips : [...fieldChips, ...noFieldChips]}
        onRemove={removeChip}
      />
    </>
  );
};
