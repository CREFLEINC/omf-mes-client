import { AlertBanner, type Column, EmptyState, SkeletonText, Table } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { ListAddButton } from '../../patterns/po-board';
import { UsageChip } from '../../patterns/usage-chip';
import { cycleText } from './inspection-assignment';
import type { InspectionItemAssignment } from './types';
import { useColumnWidths } from '../../patterns/column-resize';

const t = messages.equipmentMaster.inspection;

export interface InspectionItemsPaneProps {
  assignments: InspectionItemAssignment[];
  isLoading: boolean;
  cycleLabels: ReadonlyMap<string, string>;
  typeLabels: ReadonlyMap<string, string>;
  canEdit: boolean;
  editDisabledReason?: string;
  note?: string;
  emptyDescription?: string;
  onEdit: () => void;
  loadError: ReactNode;
}

export const InspectionItemsPane = ({
  assignments,
  isLoading,
  cycleLabels,
  typeLabels,
  canEdit,
  editDisabledReason,
  note,
  emptyDescription = t.emptyDescription,
  onEdit,
  loadError,
}: InspectionItemsPaneProps) => {
  const columns: Column<InspectionItemAssignment>[] = [
    { key: 'itemCode', header: t.fields.itemCode, width: '132px' },
    { key: 'itemName', header: t.fields.itemName },
    {
      key: 'inspectionTypeCode',
      header: t.fields.inspectionType,
      align: 'center',
      width: '108px',
      render: (row) => typeLabels.get(row.inspectionTypeCode) ?? row.inspectionTypeCode,
    },
    {
      key: 'cycle',
      header: t.fields.cycle,
      align: 'center',
      width: '116px',
      render: (row) => cycleText(row, cycleLabels),
    },
    {
      key: 'isActive',
      header: t.fields.activation,
      align: 'center',
      width: '84px',
      render: (row) => <UsageChip isActive={row.isActive} />,
    },
  ];
  const resizable = useColumnWidths(
    'omf-mes:equipment-master:columns:inspection-assignments',
    columns,
  );

  const listSlot = (): ReactNode => {
    if (loadError !== null && loadError !== undefined) return loadError;

    if (isLoading) {
      return (
        <div role="status" aria-label={t.loading}>
          <SkeletonText lines={3} />
        </div>
      );
    }

    return (
      <div
        className="equipment-master-table equipment-master-inspection-table"
        style={resizable.style}
      >
        <Table
          density="compact"
          caption={<span className="equipment-master-table-caption">{t.paneTitle}</span>}
          columns={resizable.columns}
          rows={assignments}
          getRowId={(row) => String(row.equipmentInspectionItemId)}
          empty={<EmptyState size="sm" live title={t.emptyTitle} description={emptyDescription} />}
        />
      </div>
    );
  };

  return (
    <section className="equipment-master-tab-content" aria-label={t.paneTitle}>
      <div className="equipment-master-subsection-actions">
        <div className="filter-actions">
          <ListAddButton label={t.editAction} onClick={onEdit} disabled={!canEdit} />
        </div>
        {!canEdit && editDisabledReason !== undefined && (
          <span className="field-note">{editDisabledReason}</span>
        )}
        {note !== undefined && <span className="field-note">{note}</span>}
      </div>

      {listSlot()}
    </section>
  );
};

export const InspectionLoadBanner = ({ message }: { message: string }) => (
  <AlertBanner variant="error">{message}</AlertBanner>
);
