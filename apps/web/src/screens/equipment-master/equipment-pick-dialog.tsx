import {
  Button,
  type Column,
  Dialog,
  EmptyState,
  SearchInput,
  SkeletonText,
  Table,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useState } from 'react';

import type { CodeOption } from './code-options';
import type { Equipment } from './types';

const t = messages.equipmentMaster;

export interface EquipmentPickDialogProps {
  lineName: string;
  items: Equipment[];
  isLoading: boolean;
  loadError: ReactNode;
  typeOptions: CodeOption[];
  lineLabelOf: (lineId: number | null | undefined) => string;
  onSearch: (q: string) => void;
  selectedIds: string[];
  onSelectionChange: (ids: string[]) => void;
  banner: ReactNode;
  isSaving: boolean;
  onRegister: () => void;
  onClose: () => void;
}

export const EquipmentPickDialog = ({
  lineName,
  items,
  isLoading,
  loadError,
  typeOptions,
  lineLabelOf,
  onSearch,
  selectedIds,
  onSelectionChange,
  banner,
  isSaving,
  onRegister,
  onClose,
}: EquipmentPickDialogProps) => {
  const [q, setQ] = useState('');

  const typeLabelOf = (code: string): string =>
    typeOptions.find((option) => option.value === code)?.label ?? code;

  const columns: Column<Equipment>[] = [
    { key: 'equipmentCode', header: t.fields.equipmentCode, align: 'center' },
    { key: 'equipmentName', header: t.fields.equipmentName },
    {
      key: 'equipmentTypeCode',
      header: t.fields.equipmentType,
      align: 'center',
      render: (row) => typeLabelOf(row.equipmentTypeCode),
    },
    {
      key: 'productionLineId',
      header: t.lineEquipment.currentLine,
      align: 'center',
      render: (row) => lineLabelOf(row.productionLineId),
    },
  ];

  const listSlot = (): ReactNode => {
    if (loadError !== null && loadError !== undefined) return loadError;

    if (isLoading) {
      return (
        <div role="status" aria-label={t.loading.equipments}>
          <SkeletonText lines={4} />
        </div>
      );
    }

    return (
      <div className="equipment-master-table equipment-master-pick-table">
        <Table
          density="compact"
          caption={
            <span className="equipment-master-table-caption">{t.lineEquipment.pickTitle}</span>
          }
          columns={columns}
          rows={items}
          getRowId={(row) => String(row.equipmentId)}
          selectable
          selectedIds={selectedIds}
          onSelectionChange={onSelectionChange}
          empty={
            <EmptyState
              size="sm"
              live
              title={t.lineEquipment.pickEmptyTitle}
              description={t.lineEquipment.pickEmptyDescription}
            />
          }
        />
      </div>
    );
  };

  return (
    <Dialog
      className="dialog-icon-add equipment-master-pick-dialog"
      open
      onClose={onClose}
      closeOnBackdropClick={false}
      title={`${t.lineEquipment.pickTitle} (${lineName})`}
      footer={
        <>
          <span className="equipment-master-pick-count" aria-live="polite">
            {t.lineEquipment.selectedCount(selectedIds.length)}
          </span>
          <Button variant="outlined" disabled={isSaving} onClick={onClose}>
            {messages.common.cancel}
          </Button>
          <Button
            loading={isSaving}
            disabled={isSaving || selectedIds.length === 0}
            onClick={onRegister}
          >
            {t.lineEquipment.register}
          </Button>
        </>
      }
    >
      {banner}
      <div className="filter-bar">
        <SearchInput
          label={t.equipmentFilters.searchLabel}
          placeholder={t.equipmentFilters.searchPlaceholder}
          value={q}
          onChange={(event) => setQ(event.target.value)}
          onSearch={(value) => onSearch(value)}
          clearLabel={messages.common.clear}
        />
      </div>
      {listSlot()}
    </Dialog>
  );
};
