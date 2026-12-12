import { Button, type Column, EmptyState, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { CutHint } from '../../patterns/cut-hint';
import { ListTable } from '../../patterns/list-table';
import { SERVER_STATUS_WORDS, statusWord } from '../../patterns/status-words';
import { UsageChip } from '../../patterns/usage-chip';
import { type CodeOption, statusLabel } from './code-options';
import type { Equipment } from './types';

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
      width: '144px',
      render: (row) => (
        <button type="button" className="link-cell" onClick={() => onEdit(row)}>
          {row.equipmentCode}
        </button>
      ),
    },
    {
      key: 'equipmentName',
      header: t.fields.equipmentName,
      render: (row) => (
        <CutHint className="cut-hint-text" text={row.equipmentName}>
          {row.equipmentName}
        </CutHint>
      ),
    },
    {
      key: 'equipmentTypeCode',
      header: t.fields.equipmentType,
      align: 'center',
      width: '104px',
      render: (row) => typeLabelOf(row.equipmentTypeCode),
    },
    {
      key: 'statusCode',
      header: t.fields.status,
      align: 'center',
      width: '96px',
      render: (row) =>
        statusWord(
          SERVER_STATUS_WORDS.EQUIPMENT_STATUS,
          row.statusCode,
          statusLabel(row.statusCode, statusOptions),
        ),
    },
    {
      key: 'isActive',
      header: t.fields.isActive,
      align: 'center',
      width: '88px',
      render: (row) => <UsageChip isActive={row.isActive} />,
    },
  ];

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
      <ListTable
        label={t.tabs.equipment}
        storageKey="omf-mes:equipment-master:columns:line-equipments"
        columns={columns}
        rows={items}
        getRowId={(row) => String(row.equipmentId)}
        empty={<EmptyState size="sm" live title={t.lineEquipment.emptyTitle} />}
      />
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
