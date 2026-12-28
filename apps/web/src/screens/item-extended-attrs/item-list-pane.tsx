import {
  Button,
  Checkbox,
  type Column,
  EmptyState,
  SearchInput,
  SkeletonText,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useEffect, useId, useState } from 'react';

import { hasChangedFilters } from '../../patterns/filter-more';
import { itemSpecColumn } from '../../patterns/item-spec';
import { ListTable } from '../../patterns/list-table';
import { OneLine } from '../../patterns/po-board';
import { Select } from '../../patterns/select';
import { UsageName } from '../../patterns/usage-chip';
import { EMPTY_ITEM_FILTERS, hasAnyFilter, UNASSIGNED_WAREHOUSE } from './filters';
import type { ItemTypeOption } from './item-queries';
import { codeValueName } from './options';
import { PageNav } from './page-nav';
import type { PageView } from './pagination';
import {
  canHaveProductionWarehouse,
  productionWarehouseOf,
  type ProductionWarehouseOption,
} from './production-warehouse';
import type { Item, ItemFilters } from './types';

const t = messages.itemExtendedAttrs;

const NO_ITEM_TYPES: ItemTypeOption[] = [];

export interface ItemFilterBarProps {
  applied: ItemFilters;
  onApply: (next: ItemFilters) => void;
  itemTypeOptions?: ItemTypeOption[];
  production?: { warehouses: ProductionWarehouseOption[] | undefined };
}

export const ItemFilterBar = ({
  applied,
  onApply,
  itemTypeOptions = NO_ITEM_TYPES,
  production,
}: ItemFilterBarProps) => {
  const itemTypeId = useId();
  const iqcId = useId();
  const productionWarehouseId = useId();
  const [draft, setDraft] = useState<ItemFilters>(applied);
  const { q, itemType, includeInactive, iqc, productionWarehouse } = applied;

  useEffect(() => {
    setDraft({ q, itemType, includeInactive, iqc, productionWarehouse });
  }, [q, itemType, includeInactive, iqc, productionWarehouse]);

  const typeOptions = itemTypeOptions.map((option) => ({
    value: option.code,
    label: codeValueName(itemTypeOptions, option.code),
  }));
  if (draft.itemType !== '' && !itemTypeOptions.some((option) => option.code === draft.itemType)) {
    typeOptions.push({ value: draft.itemType, label: draft.itemType });
  }
  const warehouseOptions = [
    { value: '', label: t.filters.itemTypeAll },
    { value: UNASSIGNED_WAREHOUSE, label: t.productionWarehouse.unassigned },
    ...(production?.warehouses ?? []).map((entry) => ({
      value: entry.warehouseId,
      label: entry.code,
    })),
  ];
  if (!warehouseOptions.some((option) => option.value === draft.productionWarehouse)) {
    warehouseOptions.push({
      value: draft.productionWarehouse,
      label: production?.warehouses === undefined ? t.values.loading : t.values.unknown,
    });
  }
  const isChanged = hasChangedFilters(EMPTY_ITEM_FILTERS, draft, applied);

  return (
    <form
      className="filter-bar"
      onSubmit={(event) => {
        event.preventDefault();
        onApply({ ...draft, q: draft.q.trim() });
      }}
    >
      <SearchInput
        containerClassName="item-attrs-search-input"
        label={t.filters.itemSearchLabel}
        value={draft.q}
        placeholder={t.filters.itemSearchPlaceholder}
        clearLabel={messages.common.clear}
        onChange={(event) => {
          setDraft((prev) => ({ ...prev, q: event.target.value }));
        }}
        onClear={() => {
          setDraft((prev) => ({ ...prev, q: '' }));
        }}
      />
      <div className="field-cell">
        <label className="field-label" htmlFor={itemTypeId}>
          {t.filters.itemTypeLabel}
        </label>
        <Select
          id={itemTypeId}
          value={draft.itemType}
          options={[{ value: '', label: t.filters.itemTypeAll }, ...typeOptions]}
          onChange={(value) => {
            setDraft((prev) => ({ ...prev, itemType: value }));
          }}
        />
      </div>
      <div className="field-cell">
        <label className="field-label" htmlFor={iqcId}>
          {t.filters.iqcLabel}
        </label>
        <Select
          id={iqcId}
          value={draft.iqc}
          options={[
            { value: '', label: t.filters.itemTypeAll },
            { value: 'Y', label: t.values.yes },
            { value: 'N', label: t.values.no },
          ]}
          onChange={(value) => {
            setDraft((prev) => ({ ...prev, iqc: value === 'Y' || value === 'N' ? value : '' }));
          }}
        />
      </div>
      {production !== undefined && (
        <div className="field-cell">
          <label className="field-label" htmlFor={productionWarehouseId}>
            {t.productionWarehouse.label}
          </label>
          <Select
            id={productionWarehouseId}
            value={draft.productionWarehouse}
            options={warehouseOptions}
            onChange={(value) => {
              setDraft((prev) => ({ ...prev, productionWarehouse: value }));
            }}
          />
        </div>
      )}
      <div className="field-cell field-cell-unlabeled">
        <Checkbox
          checked={applied.includeInactive}
          onChange={(event) => {
            onApply({ ...applied, includeInactive: event.target.checked });
          }}
        >
          {messages.common.includeInactive}
        </Checkbox>
      </div>
      <div className="field-cell field-cell-unlabeled filter-actions-end">
        <div className="filter-actions">
          <Button type="submit">{messages.common.search}</Button>
          {isChanged && (
            <Button
              variant="outlined"
              onClick={() => {
                setDraft(EMPTY_ITEM_FILTERS);
                onApply(EMPTY_ITEM_FILTERS);
              }}
            >
              {messages.common.reset}
            </Button>
          )}
        </div>
      </div>
    </form>
  );
};

const productionWarehouseColumn = (plantId: string): Column<Item> => ({
  key: 'productionWarehouse',
  header: t.productionWarehouse.label,
  width: '88px',
  align: 'center',
  render: (row) => {
    const assigned = productionWarehouseOf(row, plantId);
    if (assigned !== undefined) return assigned.warehouseCode;
    return canHaveProductionWarehouse(row.itemTypeCode) ? (
      <span className="production-warehouse-unassigned">{t.productionWarehouse.unassigned}</span>
    ) : (
      t.values.empty
    );
  },
});

const checkColumn = (
  items: Item[],
  checkedIds: ReadonlySet<number>,
  onCheck: (itemIds: number[]) => void,
): Column<Item> => {
  const checkable = items
    .filter((item) => canHaveProductionWarehouse(item.itemTypeCode))
    .map((item) => item.itemId);
  const checked = checkable.filter((itemId) => checkedIds.has(itemId));
  const allChecked = checkable.length > 0 && checked.length === checkable.length;

  return {
    key: 'check',
    header: (
      <Checkbox
        aria-label={t.productionWarehouse.pickAll}
        checked={allChecked}
        indeterminate={!allChecked && checked.length > 0}
        disabled={checkable.length === 0}
        onChange={() => onCheck(allChecked ? [] : checkable)}
      />
    ),
    width: '48px',
    align: 'center',
    render: (row) => {
      const isChecked = checkedIds.has(row.itemId);
      return (
        <Checkbox
          aria-label={t.productionWarehouse.pickRow(row.itemCode)}
          checked={isChecked}
          disabled={!canHaveProductionWarehouse(row.itemTypeCode)}
          onChange={() =>
            onCheck(
              isChecked
                ? checked.filter((other) => other !== row.itemId)
                : [...checked, row.itemId],
            )
          }
        />
      );
    },
  };
};

export interface ItemListPaneProps {
  items: Item[];
  isLoading: boolean;
  appliedFilters: ItemFilters;
  onApplyFilters: (next: ItemFilters) => void;
  pageView: PageView;
  onChangePage: (page: number) => void;
  pageSizes?: readonly number[];
  onChangePageSize?: (size: number) => void;
  selectedItemId: number | null;
  onSelect: (itemId: number) => void;
  onClearSelection: () => void;
  loadError: ReactNode;
  itemTypeOptions?: ItemTypeOption[];
  production?: {
    plantId: string;
    checkedIds: ReadonlySet<number>;
    onCheck: (itemIds: number[]) => void;
  };
}

export const ItemListPane = ({
  items,
  isLoading,
  appliedFilters,
  onApplyFilters,
  pageView,
  onChangePage,
  pageSizes,
  onChangePageSize,
  selectedItemId,
  onSelect,
  onClearSelection,
  loadError,
  itemTypeOptions = NO_ITEM_TYPES,
  production,
}: ItemListPaneProps) => {
  const columns: Column<Item>[] = [
    {
      key: 'itemCode',
      header: t.origin.fields.itemCode,
      width: '152px',
      render: (row) => <span className="bom-tree-code bom-code-cell">{row.itemCode}</span>,
    },
    {
      key: 'itemName',
      header: t.origin.fields.itemName,
      render: (row) => (
        <UsageName isActive={row.isActive}>
          <OneLine text={row.itemName} />
        </UsageName>
      ),
    },
    itemSpecColumn((row) => ({ itemSpec: row.erpSpec })),
    {
      key: 'itemTypeCode',
      header: t.origin.fields.itemType,
      align: 'center',
      width: '80px',
      render: (row) => codeValueName(itemTypeOptions, row.itemTypeCode),
    },
    {
      key: 'inspectionRequired',
      header: t.attrs.fields.inspectionRequired,
      width: '80px',
      align: 'center',
      render: (row) => (row.inspectionRequired ? t.values.yes : t.values.no),
    },
    ...(production === undefined ? [] : [productionWarehouseColumn(production.plantId)]),
  ];

  const emptySlot = ((): ReactNode => {
    if (pageView.isBeyondLast) {
      return (
        <EmptyState
          size="sm"
          live
          title={t.empty.beyondLastTitle}
          action={
            <Button variant="outlined" onClick={() => onChangePage(1)}>
              {t.actions.goFirstPage}
            </Button>
          }
        />
      );
    }

    if (hasAnyFilter(appliedFilters)) {
      return (
        <EmptyState
          size="sm"
          live
          title={t.empty.noMatchTitle}
          action={
            <Button variant="outlined" onClick={() => onApplyFilters(EMPTY_ITEM_FILTERS)}>
              {messages.common.reset}
            </Button>
          }
        />
      );
    }

    return <EmptyState size="sm" live title={t.empty.noneTitle} />;
  })();

  if (loadError !== null && loadError !== undefined) return loadError;

  if (isLoading) {
    return (
      <div role="status" aria-label={t.loading.items}>
        <SkeletonText lines={4} />
      </div>
    );
  }

  return (
    <>
      <ListTable
        label={t.panes.item}
        storageKey="omf-mes:item-extended-attrs:columns:items"
        minWidth="26rem"
        columns={columns}
        rows={items}
        lead={
          production === undefined
            ? undefined
            : { column: checkColumn(items, production.checkedIds, production.onCheck) }
        }
        getRowId={(row) => String(row.itemId)}
        pick={{
          columnKey: 'itemCode',
          label: (row) => t.pickItem(row.itemCode),
          currentId: selectedItemId === null ? null : String(selectedItemId),
          onPick: (row) => {
            onSelect(row.itemId);
          },
          onUnpick: onClearSelection,
        }}
        empty={emptySlot}
      />
      <PageNav
        view={pageView}
        onChange={onChangePage}
        sizes={pageSizes}
        onChangeSize={onChangePageSize}
      />
    </>
  );
};
