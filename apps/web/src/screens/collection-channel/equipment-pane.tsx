import { Button, type Column, EmptyState, SearchInput, SkeletonText, Table } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useEffect, useState } from 'react';

import { type MasterDataPlant, plantSelectOf } from '../../patterns/master-data-plant';
import { hasChangedFilters } from '../../patterns/filter-more';

import { UsageName } from '../../patterns/usage-chip';
import { ROW_PICK_CLASS, rowPickHandlers } from '../../patterns/row-pick';
import { type CodeOption, defaultEquipmentFilters } from './options';
import { SelectField } from './select-field';
import type { Equipment, EquipmentFilters } from './types';

const t = messages.collectionChannel;

export interface EquipmentPaneProps {
  items: Equipment[];
  isLoading: boolean;
  total: number | null;
  appliedFilters: EquipmentFilters;
  onApplyFilters: (next: EquipmentFilters) => void;
  plantOptions: CodeOption[];
  plant?: MasterDataPlant;
  selectedEquipmentId: number | null;
  onSelect: (equipmentId: number) => void;
  loadError: ReactNode;
}

const draftOf = (filters: EquipmentFilters): EquipmentFilters => ({
  q: filters.q,
  plantId: filters.plantId,
});

const hasAnyFilter = (filters: EquipmentFilters): boolean =>
  filters.q !== '' || filters.plantId !== '';

export const useEquipmentPane = ({
  items,
  isLoading,
  total,
  appliedFilters,
  onApplyFilters,
  plantOptions,
  plant,
  selectedEquipmentId,
  onSelect,
  loadError,
}: EquipmentPaneProps): { filter: ReactNode; list: ReactNode } => {
  const [draft, setDraft] = useState<EquipmentFilters>(draftOf(appliedFilters));
  const { q: appliedQ, plantId: appliedPlantId } = appliedFilters;

  useEffect(() => {
    setDraft({ q: appliedQ, plantId: appliedPlantId });
  }, [appliedQ, appliedPlantId]);

  const applyDraft = (overrides: Partial<EquipmentFilters> = {}): void => {
    onApplyFilters({ ...appliedFilters, ...draft, ...overrides });
  };

  const resetAll = (): void => {
    setDraft(draftOf(defaultEquipmentFilters));
    onApplyFilters(defaultEquipmentFilters);
  };

  const columns: Column<Equipment>[] = [
    {
      key: 'equipmentCode',
      header: t.fields.equipmentCode,
      width: '120px',
      align: 'center',
      render: (row) => (
        <button
          type="button"
          className={`link-cell ${ROW_PICK_CLASS}`}
          aria-current={row.equipmentId === selectedEquipmentId ? 'true' : undefined}
          aria-label={t.equipment.selectLabel(row.equipmentCode, row.equipmentName)}
          onClick={() => onSelect(row.equipmentId)}
        >
          {row.equipmentCode}
        </button>
      ),
    },
    {
      key: 'equipmentName',
      header: t.fields.equipmentName,
      render: (row) => <UsageName isActive={row.isActive}>{row.equipmentName}</UsageName>,
    },
  ];

  const emptySlot = hasAnyFilter(appliedFilters) ? (
    <EmptyState
      size="sm"
      live
      title={t.equipment.noMatchTitle}
      description={t.equipment.noMatchDescription}
      action={
        <Button variant="outlined" onClick={resetAll}>
          {messages.common.reset}
        </Button>
      }
    />
  ) : (
    <EmptyState
      size="sm"
      live
      title={t.equipment.emptyTitle}
      description={t.equipment.emptyDescription}
    />
  );

  const listSlot = (): ReactNode => {
    if (loadError !== null && loadError !== undefined) return loadError;

    if (isLoading) {
      return (
        <div role="status" aria-label={t.equipment.loading}>
          <SkeletonText lines={3} />
        </div>
      );
    }

    return (
      <div
        className="wide-table collection-channel-table collection-channel-equipment-table"
        {...rowPickHandlers}
      >
        <Table
          density="compact"
          caption={
            <span className="collection-channel-table-caption">{t.equipment.paneTitle}</span>
          }
          columns={columns}
          rows={items}
          getRowId={(row) => String(row.equipmentId)}
          empty={emptySlot}
        />
      </div>
    );
  };

  const truncated = total !== null && total > items.length;

  const plantSelect = plantSelectOf(plant, draft.plantId, [
    { value: '', label: t.equipment.plantAll },
    ...plantOptions,
  ]);

  const filter = (
    <div className="filter-bar">
      <SearchInput
        label={t.equipment.searchLabel}
        placeholder={t.equipment.searchPlaceholder}
        value={draft.q}
        onChange={(event) => setDraft((prev) => ({ ...prev, q: event.target.value }))}
        onSearch={(value) => applyDraft({ q: value })}
        clearLabel={messages.common.clear}
      />
      {plantSelect !== null && (
        <SelectField
          label={t.fields.plant}
          options={plantSelect.options}
          value={plantSelect.value}
          onChange={(value) => setDraft((prev) => ({ ...prev, plantId: value }))}
        />
      )}
      <div className="field-cell field-cell-unlabeled filter-actions-end">
        <div className="filter-actions">
          <Button onClick={() => applyDraft()}>{messages.common.search}</Button>
          {hasChangedFilters(defaultEquipmentFilters, draft, appliedFilters) && (
            <Button variant="outlined" onClick={resetAll}>
              {messages.common.reset}
            </Button>
          )}
        </div>
      </div>
    </div>
  );

  const list = (
    <>
      {truncated && total !== null && (
        <p className="field-note collection-channel-truncated" role="status">
          {t.equipment.truncated(items.length, total)}
        </p>
      )}
      {listSlot()}
    </>
  );

  return { filter, list };
};
