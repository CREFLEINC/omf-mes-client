import { type Column, EmptyState, Icon, SkeletonText, Table } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { lookupDisplayLabel } from '../../patterns/lookup-display';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { LoadErrorBanner } from '../../patterns/load-error-banner';
import { UsageChip } from '../../patterns/usage-chip';
import { useEquipmentNames, useUserNames, useVersionHistory } from './queries';
import type { CompareLabels } from './version-compare';
import {
  equipmentIdsOf,
  toHistoryRow,
  type HistoryChange,
  type HistoryRow,
} from './version-history';

const t = messages.inspectionStandard;
const usage = messages.common.usage;

const valueOf = (change: HistoryChange, value: string | undefined): ReactNode =>
  change.usage === true && (value === usage.active || value === usage.inactive) ? (
    <UsageChip isActive={value === usage.active} />
  ) : (
    value
  );

export interface VersionHistoryTableProps {
  inspectionPlanVersionId: number;
  labels: Omit<CompareLabels, 'equipment'>;
}

export const VersionHistoryTable = ({
  inspectionPlanVersionId,
  labels,
}: VersionHistoryTableProps) => {
  const history = useVersionHistory(inspectionPlanVersionId);
  const events = history.data?.items ?? [];
  const nameOf = useUserNames(events.map((event) => event.performedBy));
  const equipmentNames = useEquipmentNames(equipmentIdsOf(events));
  const historyLabels: CompareLabels = {
    ...labels,
    equipment: (equipmentId) => lookupDisplayLabel(equipmentNames, equipmentId),
  };

  if (history.isError) {
    return <LoadErrorBanner error={history.error} onRetry={() => void history.refetch()} />;
  }
  if (history.data === undefined || equipmentNames.isLoading) {
    return (
      <div role="status" aria-label={t.history.loading}>
        <SkeletonText lines={3} />
      </div>
    );
  }

  const rows = [...events]
    .sort((left, right) => right.occurredAt.localeCompare(left.occurredAt))
    .map((event) => toHistoryRow(event, historyLabels));

  const columns: Column<HistoryRow>[] = [
    {
      key: 'occurredAt',
      header: t.history.occurredAt,
      align: 'center',
      width: '160px',
      render: (row) => formatPlantDateTime(row.occurredAt) ?? t.values.empty,
    },
    {
      key: 'performedBy',
      header: t.history.performedBy,
      width: '120px',
      align: 'center',
      render: (row) =>
        row.performedBy === null
          ? t.history.system
          : (nameOf(row.performedBy) ?? t.history.unknownUser(row.performedBy)),
    },
    { key: 'action', header: t.history.action, align: 'center', width: '140px' },
    {
      key: 'changes',
      header: t.history.changes,
      render: (row): ReactNode =>
        row.changes.length === 0 ? (
          t.values.empty
        ) : (
          <ul className="inspection-standard-history-changes">
            {row.changes.map((change) => (
              <li key={`${change.label}:${change.note ?? ''}`}>
                <span className="inspection-standard-history-label">{change.label}</span>
                {change.note === undefined ? (
                  <span className="inspection-standard-history-value">
                    {valueOf(change, change.before)}
                    <Icon name="arrow_forward" size={14} aria-label="→" />
                    <span className="inspection-standard-history-after">
                      {valueOf(change, change.after)}
                    </span>
                  </span>
                ) : (
                  <span className="inspection-standard-history-note" data-tone={change.note}>
                    {change.note === 'added' ? t.history.itemAdded : t.history.itemRemoved}
                  </span>
                )}
              </li>
            ))}
          </ul>
        ),
    },
  ];

  return (
    <div className="inspection-standard-history">
      <div className="inspection-queue-table inspection-standard-table-box inspection-standard-history-rows">
        <Table
          density="compact"
          columns={columns}
          rows={rows}
          getRowId={(row) => String(row.id)}
          empty={
            <EmptyState
              size="sm"
              icon={<Icon name="history" size={32} />}
              title={t.history.none}
              description={t.history.noneDescription}
            />
          }
        />
      </div>
    </div>
  );
};
