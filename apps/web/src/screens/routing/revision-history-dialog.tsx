import {
  Button,
  Chip,
  type Column,
  Dialog,
  EmptyState,
  Icon,
  SkeletonText,
  Table,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useState } from 'react';

import { formatPlantDateTime } from '../../patterns/plant-time';
import { useRoutingHistory, useUserNames } from './queries';
import { toHistoryRow, type HistoryChange, type HistoryRow } from './revision-history';

interface ChangeRow extends HistoryRow {
  key: string;
  change: HistoryChange | null;
}

const t = messages.routing;

export interface RevisionHistoryDialogProps {
  routingId: number;
  processLabel: (processId: string) => string;
  renderLoadError: (error: unknown, onRetry: () => void) => ReactNode;
  onClose: () => void;
}

export const RevisionHistoryDialog = ({
  routingId,
  processLabel,
  renderLoadError,
  onClose,
}: RevisionHistoryDialogProps) => {
  const history = useRoutingHistory(routingId);
  const [newestFirst, setNewestFirst] = useState(true);
  const events = history.data?.items ?? [];
  const nameOf = useUserNames(events.map((event) => event.performedBy));

  const body = (): ReactNode => {
    if (history.isError) return renderLoadError(history.error, () => void history.refetch());
    if (history.data === undefined) {
      return (
        <div role="status" aria-label={t.history.loading}>
          <SkeletonText lines={3} />
        </div>
      );
    }
    const rows = [...events]
      .sort((left, right) =>
        newestFirst
          ? right.occurredAt.localeCompare(left.occurredAt)
          : left.occurredAt.localeCompare(right.occurredAt),
      )
      .map((event) => toHistoryRow(event, processLabel))
      .flatMap((row): ChangeRow[] =>
        row.changes.length === 0
          ? [{ ...row, key: String(row.id), change: null }]
          : row.changes.map((change, index) => ({
              ...row,
              key: `${String(row.id)}:${String(index)}`,
              change,
            })),
      );
    const afterCell = (change: HistoryChange): ReactNode =>
      change.note === undefined ? (
        <span className="inspection-standard-history-after">{change.after}</span>
      ) : (
        <span className="inspection-standard-history-note" data-tone={change.note}>
          {change.note === 'added' ? t.history.operationAdded : t.history.operationRemoved}
        </span>
      );
    const columns: Column<ChangeRow>[] = [
      {
        key: 'occurredAt',
        header: t.history.occurredAt,
        align: 'center',
        width: '160px',
        sortable: true,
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
        key: 'field',
        header: t.history.changeField,
        align: 'center',
        render: (row) => row.change?.label ?? t.values.empty,
      },
      {
        key: 'before',
        header: t.history.before,
        render: (row) =>
          row.change === null || row.change.note !== undefined
            ? t.values.empty
            : (row.change.before ?? t.values.empty),
      },
      {
        key: 'after',
        header: t.history.after,
        render: (row) => (row.change === null ? t.values.empty : afterCell(row.change)),
      },
    ];
    return (
      <div className="inspection-queue-table inspection-standard-table-box inspection-standard-history-rows routing-history-rows">
        <Table
          density="compact"
          columns={columns}
          rows={rows}
          sort={{ key: 'occurredAt', direction: newestFirst ? 'descending' : 'ascending' }}
          onSortChange={() => setNewestFirst((value) => !value)}
          getRowId={(row) => row.key}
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
    );
  };

  return (
    <Dialog
      open
      size="lg"
      className="dialog-icon-history routing-history-dialog"
      closeOnBackdropClick={false}
      showCloseButton={false}
      title={
        <span className="inspection-standard-dialog-title">
          {t.history.title}
          <Chip variant="status" size="sm" status="idle">
            {t.history.range}
          </Chip>
        </span>
      }
      onClose={onClose}
      footer={
        <Button variant="outlined" onClick={onClose}>
          {messages.common.close}
        </Button>
      }
    >
      {body()}
    </Dialog>
  );
};
