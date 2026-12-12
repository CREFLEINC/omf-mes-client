import { Button, Checkbox, Icon, SearchInput } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useState, type ReactNode } from 'react';

import {
  FilterMoreButton,
  HiddenFilterChips,
  hasChangedFilters,
  useFilterMore,
} from '../../patterns/filter-more';

import {
  EMPTY_FILTERS,
  hasScopeCondition,
  toFilterChips,
  type BalanceFilters,
  type FilterChipNames,
} from './filters';
import type { StockCodeNames } from './code-names';
import { ItemSelectField, SelectField } from './select-field';
import type { SelectOption } from './types';

const t = messages.stockStatus;

const VISIBLE_KEYS: readonly (keyof BalanceFilters)[] = ['warehouse', 'item', 'inboundLotNo'];

export interface BalanceFilterBarProps {
  appliedFilters: BalanceFilters;
  warehouseOptions: SelectOption[];
  lotOptions: SelectOption[];
  locationOptions: SelectOption[];
  qualityStatusOptions: readonly string[];
  inventoryStatusOptions: readonly string[];
  ownershipOptions: readonly string[];
  chipNames: FilterChipNames;
  referencesFailed: boolean;
  onRetryReferences: () => void;
  onWarehouseChange?: (warehouse: string) => void;
  onSearch: (filters: BalanceFilters) => void;
  onRemoveFilter: (key: keyof BalanceFilters) => void;
  onReset: () => void;
  codeNames?: StockCodeNames;
  extraActions?: ReactNode;
  trailingAction?: ReactNode;
  refreshSlot?: ReactNode;
}

export const BalanceFilterBar = ({
  appliedFilters,
  warehouseOptions,
  lotOptions,
  locationOptions,
  qualityStatusOptions,
  inventoryStatusOptions,
  ownershipOptions,
  chipNames,
  referencesFailed,
  onRetryReferences,
  onWarehouseChange,
  onSearch,
  onRemoveFilter,
  onReset,
  codeNames,
  extraActions,
  trailingAction,
  refreshSlot,
}: BalanceFilterBarProps) => {
  const reasonId = useId();
  const more = useFilterMore();

  const [filters, setFilters] = useState<BalanceFilters>(appliedFilters);

  const {
    warehouse: appliedWarehouse,
    item: appliedItem,
    lot: appliedLot,
    location: appliedLocation,
    qualityStatus: appliedQualityStatus,
    inventoryStatus: appliedInventoryStatus,
    ownership: appliedOwnership,
    includeZero: appliedIncludeZero,
    pendingOnly: appliedPendingOnly,
    inboundLotNo: appliedInboundLotNo,
  } = appliedFilters;

  useEffect(() => {
    setFilters({
      warehouse: appliedWarehouse,
      item: appliedItem,
      lot: appliedLot,
      location: appliedLocation,
      qualityStatus: appliedQualityStatus,
      inventoryStatus: appliedInventoryStatus,
      ownership: appliedOwnership,
      includeZero: appliedIncludeZero,
      pendingOnly: appliedPendingOnly,
      inboundLotNo: appliedInboundLotNo,
    });
  }, [
    appliedWarehouse,
    appliedItem,
    appliedLot,
    appliedLocation,
    appliedQualityStatus,
    appliedInventoryStatus,
    appliedOwnership,
    appliedIncludeZero,
    appliedPendingOnly,
    appliedInboundLotNo,
  ]);

  const searchReason = hasScopeCondition(filters) ? null : t.reasons.warehouseRequired;

  const search = (): void => {
    if (searchReason !== null) return;

    onSearch(filters);
  };

  const searchInboundLotNo = (value: string): void => {
    const next = { ...filters, inboundLotNo: value };

    setFilters(next);
    if (!hasScopeCondition(next)) return;

    onSearch(next);
  };

  const reset = (): void => {
    setFilters(EMPTY_FILTERS);
    onWarehouseChange?.('');
    onReset();
  };

  const hiddenChips = toFilterChips(appliedFilters, chipNames).filter(
    (chip) => !VISIBLE_KEYS.includes(chip.key) && !more.isOpen,
  );
  const isChanged = hasChangedFilters(EMPTY_FILTERS, filters, appliedFilters);
  const moreCount =
    [
      appliedFilters.location,
      appliedFilters.lot,
      appliedFilters.qualityStatus,
      appliedFilters.inventoryStatus,
      appliedFilters.ownership,
    ].filter((value) => value !== '').length +
    Number(appliedFilters.includeZero) +
    Number(appliedFilters.pendingOnly);

  const withAll = (options: readonly SelectOption[]): SelectOption[] => [
    { value: '', label: t.filters.all },
    ...options,
  ];

  const codeOptions = (
    codes: readonly string[],
    nameOf?: (code: string) => string,
  ): SelectOption[] =>
    withAll(codes.map((code) => ({ value: code, label: nameOf?.(code) ?? code })));

  return (
    <>
      <div className="filter-bar">
        <SelectField
          fixedWidth
          required
          label={t.filterLabels.warehouse}
          options={withAll(warehouseOptions)}
          value={filters.warehouse}
          labelHint={
            searchReason === null ? undefined : (
              <span id={reasonId} className="visually-hidden">
                {searchReason}
              </span>
            )
          }
          onChange={(value) => {
            setFilters((prev) => ({
              ...prev,
              warehouse: value,
              location: prev.warehouse === value ? prev.location : '',
            }));
            onWarehouseChange?.(value);
          }}
        />
        <ItemSelectField
          fixedWidth
          label={t.filterLabels.item}
          leadingOptions={withAll([])}
          value={filters.item}
          onChange={(value) => {
            setFilters((prev) => ({ ...prev, item: value }));
          }}
        />

        <div className="field-cell filter-field-md">
          <SearchInput
            label={t.filterLabels.inboundLotNo}
            placeholder={t.fields.inboundLotNoPlaceholder}
            value={filters.inboundLotNo}
            clearLabel={messages.common.clear}
            onChange={(event) => {
              const inboundLotNo = event.target.value;
              setFilters((prev) => ({ ...prev, inboundLotNo }));
            }}
            onSearch={searchInboundLotNo}
            onClear={() => {
              setFilters((prev) => ({ ...prev, inboundLotNo: '' }));
            }}
          />
        </div>

        <div className="field-cell field-cell-unlabeled filter-actions-end">
          <div className="filter-actions">
            <Button
              disabled={searchReason !== null}
              aria-describedby={searchReason === null ? undefined : reasonId}
              onClick={search}
            >
              {messages.common.search}
            </Button>
            {isChanged && (
              <Button variant="outlined" onClick={reset}>
                {messages.common.reset}
              </Button>
            )}
            <FilterMoreButton
              open={more.isOpen}
              controlsId={more.id}
              onToggle={more.toggle}
              count={moreCount}
            />
            {refreshSlot !== undefined && (
              <div className="stock-status-refresh-slot is-inline">{refreshSlot}</div>
            )}
            {(trailingAction !== undefined || extraActions !== undefined) && (
              <span className="inspection-standard-filter-divider" aria-hidden />
            )}
            {trailingAction}
            {extraActions}
          </div>
        </div>
      </div>

      <div id={more.id} className="stock-status-filter-more" hidden={!more.isOpen}>
        <div className="filter-bar">
          <SelectField
            optionWidth="codeName"
            label={t.filterLabels.location}
            options={withAll(locationOptions)}
            value={filters.location}
            onChange={(value) => {
              setFilters((prev) => ({ ...prev, location: value }));
            }}
          />
          <SelectField
            optionWidth="codeName"
            label={t.filterLabels.lot}
            options={withAll(lotOptions)}
            value={filters.lot}
            onChange={(value) => {
              setFilters((prev) => ({ ...prev, lot: value }));
            }}
          />

          <SelectField
            optionWidth="code"
            label={t.filterLabels.qualityStatus}
            options={codeOptions(qualityStatusOptions, codeNames?.quality)}
            value={filters.qualityStatus}
            onChange={(value) => {
              setFilters((prev) => ({ ...prev, qualityStatus: value }));
            }}
          />
          <SelectField
            optionWidth="code"
            label={t.filterLabels.inventoryStatus}
            options={codeOptions(inventoryStatusOptions, codeNames?.inventory)}
            value={filters.inventoryStatus}
            onChange={(value) => {
              setFilters((prev) => ({ ...prev, inventoryStatus: value }));
            }}
          />
          <SelectField
            optionWidth="code"
            label={t.filterLabels.ownership}
            options={codeOptions(ownershipOptions, codeNames?.ownership)}
            value={filters.ownership}
            onChange={(value) => {
              setFilters((prev) => ({ ...prev, ownership: value }));
            }}
          />
        </div>
        <div className="filter-bar stock-status-filter-checks">
          <div className="field-cell">
            <Checkbox
              checked={filters.includeZero}
              onChange={(event) => {
                setFilters((prev) => ({ ...prev, includeZero: event.target.checked }));
              }}
            >
              {t.fields.includeZero}
            </Checkbox>
          </div>
          <div className="field-cell">
            <Checkbox
              checked={filters.pendingOnly}
              onChange={(event) => {
                setFilters((prev) => ({ ...prev, pendingOnly: event.target.checked }));
              }}
            >
              {t.fields.pendingOnly}
            </Checkbox>
          </div>
        </div>
      </div>

      <HiddenFilterChips open={false} chips={hiddenChips} onRemove={onRemoveFilter} />

      {referencesFailed && (
        <div className="field-cell">
          <span className="field-note">{t.reasons.filterReferencesFailed}</span>
          <Button variant="outlined" size="sm" onClick={onRetryReferences}>
            {messages.common.retry}
          </Button>
        </div>
      )}
    </>
  );
};
