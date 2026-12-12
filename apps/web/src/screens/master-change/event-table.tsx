import { Button, type Column, EmptyState, SkeletonText, Table } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { toValueKeys } from './diff-entries';
import { formatDateTime } from './event-format';
import type { AuditEventView } from './types';

const t = messages.masterChange;

export interface EventTableProps {
  rows: AuditEventView[];
  isLoading: boolean;
  hasPeriod: boolean;
  isBeyondLast: boolean;
  onFirstPage: () => void;
  onOpenDiff: (id: number) => void;
}

const orEmptyMark = (value: string | null): ReactNode => value ?? t.values.empty;

export const EventTable = ({
  rows,
  isLoading,
  hasPeriod,
  isBeyondLast,
  onFirstPage,
  onOpenDiff,
}: EventTableProps) => {
  const columns: Column<AuditEventView>[] = [
    {
      key: 'occurredAt',
      header: t.table.occurredAt,
      align: 'center',
      width: '148px',
      render: (row) => orEmptyMark(formatDateTime(row.occurredAt)),
    },
    { key: 'targetTypeCode', header: t.table.targetType, align: 'center', width: '132px' },
    {
      key: 'targetId',
      header: t.table.targetId,
      width: '112px',
      render: (row) => String(row.targetId),
    },
    { key: 'eventTypeCode', header: t.table.eventType, align: 'center', width: '132px' },
    {
      key: 'performedBy',
      header: t.table.performedBy,

      width: '96px',
      render: (row) => orEmptyMark(row.performedBy === null ? null : String(row.performedBy)),
    },
    {
      key: 'changedKeys',
      header: t.table.changedKeys,
      render: (row) => {
        const keys = toValueKeys(row.beforeValue, row.afterValue);

        return orEmptyMark(keys.length === 0 ? null : keys.join(', '));
      },
    },
    {
      key: 'diff',
      header: t.table.diff,
      align: 'center',
      width: '88px',
      render: (row) => (
        <Button
          variant="outlined"
          size="sm"
          aria-label={t.actions.viewDiffRow(
            formatDateTime(row.occurredAt) ?? String(row.auditEventId),
          )}
          onClick={() => {
            onOpenDiff(row.auditEventId);
          }}
        >
          {t.actions.viewDiff}
        </Button>
      ),
    },
  ];

  if (isLoading) {
    return (
      <div role="status" aria-label={t.loading.events}>
        <SkeletonText lines={3} />
      </div>
    );
  }

  const emptySlot = (): ReactNode => {
    if (!hasPeriod) {
      return (
        <EmptyState
          size="sm"
          title={t.empty.noPeriodTitle}
          description={t.empty.noPeriodDescription}
        />
      );
    }

    if (isBeyondLast) {
      return (
        <EmptyState
          size="sm"
          live
          title={t.empty.beyondLastTitle}
          description={t.empty.beyondLastDescription}
          action={
            <Button variant="outlined" onClick={onFirstPage}>
              {t.actions.goFirstPage}
            </Button>
          }
        />
      );
    }

    return (
      <EmptyState
        size="sm"
        live
        title={t.empty.noResultTitle}
        description={t.empty.noResultDescription}
      />
    );
  };

  return (
    <div className="wide-table">
      <Table
        density="compact"
        columns={columns}
        rows={rows}
        getRowId={(row) => String(row.auditEventId)}
        empty={emptySlot()}
      />
    </div>
  );
};
