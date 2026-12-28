import { Button, type Column, EmptyState, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { CutHint } from '../../patterns/cut-hint';
import { ListTable } from '../../patterns/list-table';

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

const oneLine = (text: string): ReactNode => (
  <CutHint className="cut-hint-text" text={text}>
    {text}
  </CutHint>
);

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
    {
      key: 'targetTypeCode',
      header: t.table.targetType,
      align: 'center',
      width: '272px',
      render: (row) => oneLine(row.targetTypeCode),
    },
    {
      key: 'targetId',
      header: t.table.targetId,
      width: '112px',
      align: 'center',
      render: (row) => String(row.targetId),
    },
    {
      key: 'eventTypeCode',
      header: t.table.eventType,
      align: 'center',
      width: '152px',
      render: (row) => oneLine(row.eventTypeCode),
    },
    {
      key: 'performedBy',
      header: t.table.performedBy,
      width: '96px',
      align: 'center',
      render: (row) => orEmptyMark(row.performedBy === null ? null : String(row.performedBy)),
    },
    {
      key: 'changedKeys',
      header: t.table.changedKeys,
      render: (row) => {
        const keys = toValueKeys(row.beforeValue, row.afterValue);

        return keys.length === 0 ? t.values.empty : oneLine(keys.join(', '));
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
    <ListTable
      label={t.title}
      storageKey="omf-mes:master-change:columns:events"
      columns={columns}
      rows={rows}
      getRowId={(row) => String(row.auditEventId)}
      empty={emptySlot()}
    />
  );
};
