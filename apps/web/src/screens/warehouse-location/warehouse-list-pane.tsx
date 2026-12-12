import { Button, Chip, type Column, EmptyState, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { BoardTable } from '../../patterns/board-table';
import { type LookupSource, lookupDisplayLabel } from '../../patterns/lookup-display';
import { OneLine } from '../../patterns/po-board';
import { UsageChip } from '../../patterns/usage-chip';
import { codeLabel, defaultWarehouseFilters } from './code-options';
import type { LookupEntry, Warehouse, WarehouseFilters } from './types';

export interface WarehouseListPaneProps {
  items: Warehouse[];
  isLoading: boolean;
  appliedFilters: WarehouseFilters;
  onApplyFilters: (next: WarehouseFilters) => void;
  selectedWarehouseId: number | null;
  onSelect: (warehouseId: number) => void;
  loadError: ReactNode;
  warehouseTypeOptions: { value: string; label: string }[];
  plants: LookupSource<LookupEntry>;
}

const t = messages.warehouseLocation;

const hasAnyFilter = (filters: WarehouseFilters): boolean =>
  filters.q !== '' ||
  filters.plantId !== '' ||
  filters.warehouseTypeCode !== '' ||
  filters.includeInactive;

export const WarehouseListPane = ({
  items,
  isLoading,
  appliedFilters,
  onApplyFilters,
  selectedWarehouseId,
  onSelect,
  loadError,
  warehouseTypeOptions,
  plants,
}: WarehouseListPaneProps) => {
  const columns: Column<Warehouse>[] = [
    { key: 'warehouseCode', header: t.fields.warehouseCode, width: '140px' },
    {
      key: 'warehouseName',
      header: t.fields.warehouseName,
      render: (row) => <OneLine text={row.warehouseName} />,
    },
    {
      key: 'plantId',
      header: t.fields.plant,
      width: '140px',
      render: (row) => <OneLine text={lookupDisplayLabel(plants, row.plantId)} />,
    },
    {
      key: 'warehouseTypeCode',
      header: t.fields.warehouseType,
      align: 'center',
      width: '110px',
      render: (row) => codeLabel(row.warehouseTypeCode, warehouseTypeOptions),
    },
    {
      key: 'isActive',
      header: t.fields.isActive,
      align: 'center',
      width: '90px',
      render: (row) =>
        row.isExternal ? (
          <Chip size="sm" status="idle">
            {t.fields.isExternal}
          </Chip>
        ) : (
          <UsageChip isActive={row.isActive} />
        ),
    },
  ];

  const emptySlot = hasAnyFilter(appliedFilters) ? (
    <EmptyState
      size="sm"
      live
      title={t.empty.warehouseNoMatchTitle}
      action={
        <Button variant="outlined" onClick={() => onApplyFilters(defaultWarehouseFilters)}>
          {messages.common.reset}
        </Button>
      }
    />
  ) : (
    <EmptyState size="sm" live title={t.empty.warehouseNoneTitle} />
  );

  if (loadError !== null && loadError !== undefined) return loadError;

  if (isLoading) {
    return (
      <div role="status" aria-label={t.loading.warehouses}>
        <SkeletonText lines={3} />
      </div>
    );
  }

  return (
    <BoardTable
      label={t.panes.list}
      columns={columns}
      rows={items}
      getRowId={(row) => String(row.warehouseId)}
      widthKey="omf-mes:warehouse-location:list-widths"
      minWidth="640px"
      pick={{
        columnKey: 'warehouseCode',
        label: (row) => row.warehouseCode,
        currentId: selectedWarehouseId === null ? null : String(selectedWarehouseId),
        onPick: (row) => onSelect(row.warehouseId),
      }}
      empty={emptySlot}
    />
  );
};
