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
  /** 이미 등록된 설비를 골라 이 생산라인에 담는다 — 새 설비 등록은 화면 수준 「설비」 탭만 한다(사용자 결정 2026-11-30) */
  onPick: () => void;
  onEdit: (equipment: Equipment) => void;
}

/**
 * 생산라인 상세의 설비 탭 — 이 생산라인에 속한 설비와, 설비를 골라 담는 자리.
 *
 * 공장 전체 설비를 다루는 자리는 화면 수준 「설비」 탭이다. 여기는 «이 생산라인» 만 본다(사용자 결정 2026-11-30).
 */
export const LineEquipmentPane = ({
  items,
  isLoading,
  loadError,
  typeOptions,
  statusOptions,
  onPick,
  onEdit,
}: LineEquipmentPaneProps) => {
  /** ⛔ 이름을 모르는 코드는 지어내지 않고 그대로 쓴다(G-9). */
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
  /* 머리칸 오른쪽 끝을 끌어 열 폭을 바꾼다 — 표마다 브라우저에 남는다(사용자 지시 2026-11-30). */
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
          empty={
            <EmptyState
              size="sm"
              live
              title={t.lineEquipment.emptyTitle}
              description={t.lineEquipment.emptyDescription}
            />
          }
        />
      </div>
    );
  };

  return (
    <section className="equipment-master-tab-content" aria-label={t.tabs.equipment}>
      <div className="filter-actions equipment-master-line-equipment-actions">
        <Button onClick={onPick}>{t.lineEquipment.pickAction}</Button>
      </div>
      {listSlot()}
    </section>
  );
};
