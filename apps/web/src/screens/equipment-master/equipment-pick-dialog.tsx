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
  /** 담을 생산라인의 이름 — 창 머리에 둔다 */
  lineName: string;
  /** 고를 수 있는 설비(이 생산라인에 이미 있는 것은 뺀 것) */
  items: Equipment[];
  isLoading: boolean;
  loadError: ReactNode;
  typeOptions: CodeOption[];
  /** 지금 소속된 생산라인의 이름 */
  lineLabelOf: (lineId: number | null | undefined) => string;
  onSearch: (q: string) => void;
  selectedIds: string[];
  onSelectionChange: (ids: string[]) => void;
  /** 저장 실패 · 중간에 멈춤 안내 */
  banner: ReactNode;
  isSaving: boolean;
  onRegister: () => void;
  onClose: () => void;
}

/**
 * 이미 등록된 설비를 골라 이 생산라인에 담는 창.
 *
 * 다른 생산라인에 속한 설비도 고를 수 있다 — 고르면 이 생산라인으로 옮겨진다. 그래서 「현재 생산라인」 열을 둔다.
 * 스크림을 눌러 닫지 않는다 — 고른 것을 지킨다(설비 등록 창과 같다).
 */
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
    { key: 'equipmentCode', header: t.fields.equipmentCode },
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
