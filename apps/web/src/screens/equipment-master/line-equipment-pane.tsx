import { Button, type Column, EmptyState, SkeletonText, Table } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { UsageChip } from '../../patterns/usage-chip';
import { type CodeOption, statusLabel } from './code-options';
import type { Equipment } from './types';
import { useColumnWidths } from '../../patterns/column-resize';

const t = messages.equipmentMaster;

export interface LineEquipmentPaneProps {
  items: Equipment[];
  isLoading: boolean;
  loadError: ReactNode;
  typeOptions: CodeOption[];
  statusOptions: CodeOption[];
  onPick: () => void;
  onEdit: (equipment: Equipment) => void;
}

export const LineEquipmentPane = ({
  items,
  isLoading,
  loadError,
  typeOptions,
  statusOptions,
  onPick,
  onEdit,
}: LineEquipmentPaneProps) => {
  const typeLabelOf = (code: string): string =>
    typeOptions.find((option) => option.value === code)?.label ?? code;

  const columns: Column<Equipment>[] = [
    {
      key: 'equipmentCode',
      header: t.fields.equipmentCode,
      render: (row) => (
        <button type="button" className="link-cell" onClick={() => onEdit(row)}>
          {row.equipmentCode}
        </button>
      ),
    },
    { key: 'equipmentName', header: t.fields.equipmentName },
    {
      key: 'equipmentTypeCode',
      header: t.fields.equipmentType,
      align: 'center',
      render: (row) => typeLabelOf(row.equipmentTypeCode),
    },
    {
      key: 'statusCode',
      header: t.fields.status,
      align: 'center',
      render: (row) => statusLabel(row.statusCode, statusOptions),
    },
    {
      key: 'isActive',
      header: t.fields.isActive,
      align: 'center',
      render: (row) => <UsageChip isActive={row.isActive} />,
    },
  ];
  const resizable = useColumnWidths('omf-mes:equipment-master:columns:line-equipments', columns);

  const listSlot = (): ReactNode => {
    if (loadError !== null && loadError !== undefined) return loadError;

    if (isLoading) {
      return (
        <div role="status" aria-label={t.loading.equipments}>
          <SkeletonText lines={3} />
        </div>
      );
    }

    return (
      <div className="equipment-master-table" style={resizable.style}>
        <Table
          density="compact"
          caption={<span className="equipment-master-table-caption">{t.tabs.equipment}</span>}
          columns={resizable.columns}
          rows={items}
          getRowId={(row) => String(row.equipmentId)}
          empty={<EmptyState size="sm" live title={t.lineEquipment.emptyTitle} />}
        />
      </div>
    );
  };

  return (
    <section className="equipment-master-tab-content" aria-label={t.tabs.equipment}>
      <div className="filter-actions equipment-master-line-equipment-actions">
        <Button size="sm" onClick={onPick}>
          {t.lineEquipment.pickAction}
        </Button>
      </div>
      {listSlot()}
    </section>
  );
};
