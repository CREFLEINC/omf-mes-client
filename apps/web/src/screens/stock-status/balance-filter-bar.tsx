import { Button, Checkbox, SearchInput, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useState, type ReactNode } from 'react';

import {
  FilterMoreButton,
  HiddenFilterChips,
  hasChangedFilters,
  useFilterMore,
} from '../../patterns/filter-more';
import { ItemSelect } from '../../patterns/item-select';
import { STOCK_SCOPE_ITEM_TYPES } from '../../patterns/stock-scope';

import {
  EMPTY_FILTERS,
  hasBalanceOnlyFilter,
  toFilterChips,
  toSearchedFilters,
  type BalanceFilters,
  type FilterChipNames,
} from './filters';
import type { StockCodeNames } from './code-names';
import { FieldLabel } from './field-label';
import { useLotSource } from './lookups';
import { ItemSelectField, SelectField } from './select-field';
import type { SelectOption } from './types';

const t = messages.stockStatus;

const VISIBLE_KEYS: readonly (keyof BalanceFilters)[] = ['warehouse', 'item', 'lotNo'];
const MATERIAL_VISIBLE_KEYS: readonly (keyof BalanceFilters)[] = ['warehouse'];

const FINISHED_ITEM_TYPES = ['FINISHED', 'MERCHANDISE'] as const;

export interface BalanceFilterBarProps {
  appliedFilters: BalanceFilters;
  warehouseOptions: SelectOption[];
  selectedLot: SelectOption | null;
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
  finishedItemPlantId?: string | null;
  alwaysShowsZero?: boolean;
  hasStockChips?: boolean;
}

export const BalanceFilterBar = ({
  appliedFilters,
  warehouseOptions,
  selectedLot,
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
  finishedItemPlantId = null,
  alwaysShowsZero = false,
  hasStockChips = false,
}: BalanceFilterBarProps) => {
  const isMaterial = finishedItemPlantId !== null;
  const more = useFilterMore();
  const finishedItemId = useId();

  const [filters, setFilters] = useState<BalanceFilters>(appliedFilters);
  const lotSource = useLotSource(filters.item === '' ? null : Number(filters.item));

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
    lotNo: appliedLotNo,
    inboundLotNo: appliedInboundLotNo,
    plantWide: appliedPlantWide,
    finishedItem: appliedFinishedItem,
    productionQty: appliedProductionQty,
    keyword: appliedKeyword,
    stockStatus: appliedStockStatus,
    itemType: appliedItemType,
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
      lotNo: appliedLotNo,
      inboundLotNo: appliedInboundLotNo,
      plantWide: appliedPlantWide,
      finishedItem: appliedFinishedItem,
      productionQty: appliedProductionQty,
      keyword: appliedKeyword,
      stockStatus: appliedStockStatus,
      itemType: appliedItemType,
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
    appliedLotNo,
    appliedInboundLotNo,
    appliedPlantWide,
    appliedFinishedItem,
    appliedProductionQty,
    appliedKeyword,
    appliedStockStatus,
    appliedItemType,
  ]);

  const search = (): void => {
    onSearch(toSearchedFilters(filters));
  };

  const searchNumber = (key: 'lotNo' | 'inboundLotNo', value: string): void => {
    const next = { ...filters, [key]: value };

    setFilters(next);
    onSearch(toSearchedFilters(next));
  };

  const reset = (): void => {
    setFilters(EMPTY_FILTERS);
    onWarehouseChange?.('');
    onReset();
  };

  const hiddenChips = toFilterChips(appliedFilters, chipNames).filter(
    (chip) =>
      !(hasStockChips && chip.key === 'includeZero') &&
      !(isMaterial ? MATERIAL_VISIBLE_KEYS : VISIBLE_KEYS).includes(chip.key) &&
      !more.isOpen,
  );
  const isChanged = hasChangedFilters(EMPTY_FILTERS, filters, appliedFilters);
  const moreCount =
    [
      appliedFilters.location,
      appliedFilters.lot,
      appliedFilters.qualityStatus,
      appliedFilters.inventoryStatus,
      appliedFilters.ownership,
      appliedFilters.inboundLotNo,
      ...(isMaterial ? [appliedFilters.lotNo, appliedFilters.item] : []),
    ].filter((value) => value !== '').length +
    Number(appliedFilters.includeZero && !hasStockChips) +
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

  const numberField = (key: 'lotNo' | 'inboundLotNo', placeholder: string) => (
    <div className="field-cell filter-field-md">
      <SearchInput
        label={t.filterLabels[key]}
        placeholder={placeholder}
        value={filters[key]}
        clearLabel={messages.common.clear}
        onChange={(event) => {
          const value = event.target.value;
          setFilters((prev) => ({ ...prev, [key]: value }));
        }}
        onSearch={(value) => {
          searchNumber(key, value);
        }}
        onClear={() => {
          setFilters((prev) => ({ ...prev, [key]: '' }));
        }}
      />
    </div>
  );

  return (
    <>
      <div className="filter-bar">
        <SelectField
          fixedWidth
          label={t.filterLabels.warehouse}
          options={withAll(warehouseOptions)}
          value={filters.warehouse}
          onChange={(value) => {
            setFilters((prev) => ({
              ...prev,
              warehouse: value,
              location: prev.warehouse === value ? prev.location : '',
            }));
            onWarehouseChange?.(value);
          }}
        />
        {isMaterial ? (
          <>
            {filters.finishedItem === '' && (
              <div className="stock-status-item-type">
                <SelectField
                  fixedWidth
                  label={t.filterLabels.itemType}
                  options={withAll(
                    STOCK_SCOPE_ITEM_TYPES.material.map((type) => ({
                      value: type,
                      label: t.material.whereUsed.types[type] ?? type,
                    })),
                  )}
                  value={filters.itemType}
                  onChange={(itemType) => {
                    const next = { ...filters, itemType };
                    setFilters(next);
                    onSearch(toSearchedFilters(next));
                  }}
                />
              </div>
            )}
            <div className="field-cell filter-field-md stock-status-finished-item">
              <FieldLabel htmlFor={finishedItemId} label={t.filterLabels.finishedItem} />
              <ItemSelect
                id={finishedItemId}
                itemTypeCodes={FINISHED_ITEM_TYPES}
                plantId={finishedItemPlantId}
                leadingOptions={withAll([])}
                value={filters.finishedItem}
                onChange={(value) => {
                  const next = {
                    ...filters,
                    finishedItem: value,
                    itemType: value === '' ? filters.itemType : '',
                    productionQty:
                      value === ''
                        ? ''
                        : filters.productionQty === ''
                          ? '1'
                          : filters.productionQty,
                  };
                  setFilters(next);
                  onSearch(toSearchedFilters(next));
                }}
              />
            </div>
            {filters.finishedItem !== '' && (
              <div className="field-cell stock-status-production-qty">
                <TextField
                  type="number"
                  min={1}
                  step={1}
                  label={t.filterLabels.productionQty}
                  value={filters.productionQty}
                  onChange={(event) => {
                    const productionQty = event.target.value;
                    setFilters((prev) => ({ ...prev, productionQty }));
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && !event.nativeEvent.isComposing) search();
                  }}
                  onBlur={() => {
                    if (filters.productionQty !== appliedProductionQty) search();
                  }}
                />
              </div>
            )}
            <div className="field-cell filter-field-md">
              <SearchInput
                label={t.filterLabels.keyword}
                placeholder={t.fields.keywordPlaceholder}
                value={filters.keyword}
                clearLabel={messages.common.clear}
                onChange={(event) => {
                  const keyword = event.target.value;
                  setFilters((prev) => ({ ...prev, keyword }));
                }}
                onSearch={(keyword) => {
                  const next = { ...filters, keyword };
                  setFilters(next);
                  onSearch(toSearchedFilters(next));
                }}
                onClear={() => {
                  setFilters((prev) => ({ ...prev, keyword: '' }));
                }}
              />
            </div>
          </>
        ) : (
          <>
            <ItemSelectField
              fixedWidth
              label={t.filterLabels.item}
              leadingOptions={withAll([])}
              value={filters.item}
              onChange={(value) => {
                setFilters((prev) => ({
                  ...prev,
                  item: value,
                  lot: value === prev.item ? prev.lot : '',
                }));
              }}
            />
            {numberField('lotNo', t.fields.lotNoPlaceholder)}
          </>
        )}

        <div className="field-cell field-cell-unlabeled filter-actions-end">
          <div className="filter-actions">
            <Button onClick={search}>{messages.common.search}</Button>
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
          {numberField('inboundLotNo', t.fields.inboundLotNoPlaceholder)}
          {!isMaterial && (
            <SelectField
              optionWidth="codeName"
              label={t.filterLabels.lot}
              options={withAll([])}
              paged={{ ...lotSource, selectedOption: selectedLot }}
              value={filters.lot}
              onChange={(value) => {
                setFilters((prev) => ({ ...prev, lot: value }));
              }}
            />
          )}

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
          {!hasStockChips && (!alwaysShowsZero || hasBalanceOnlyFilter(filters)) && (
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
          )}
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
