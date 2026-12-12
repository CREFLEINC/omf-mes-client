import { Button, Chip, type Column, EmptyState, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { BoardTable } from '../../patterns/board-table';
import { useColumnOrder } from '../../patterns/column-grip-order';
import { OneLine } from '../../patterns/po-board';
import { directionName, documentNoOf, interfaceName, messageTitleOf } from './message-labels';
import { formatDateTime, toStatusView } from './message-status';
import type { IntegrationMessageRow } from './types';

const t = messages.integrationSync;

export interface MessageTableProps {
  rows: IntegrationMessageRow[];
  isLoading: boolean;
  hasPeriod: boolean;
  isBeyondLast: boolean;
  onFirstPage: () => void;
  onOpenDetail: (id: number) => void;
  onCloseDetail: () => void;
  openedId?: number | null;
  onRetry: (row: IntegrationMessageRow) => void;
  retryingId: number | null;
  selectedIds: readonly string[];
  onSelectionChange: (nextIds: string[]) => void;
  now: Date;
}

const orEmptyMark = (value: string | null): ReactNode => value ?? t.values.empty;

export const MessageTable = ({
  rows,
  isLoading,
  hasPeriod,
  isBeyondLast,
  onFirstPage,
  onOpenDetail,
  onCloseDetail,
  openedId = null,
  onRetry,
  retryingId,
  selectedIds,
  onSelectionChange,
  now,
}: MessageTableProps) => {
  const columns: Column<IntegrationMessageRow>[] = [
    {
      key: 'directionCode',
      header: t.table.direction,
      align: 'center',
      width: '120px',
      render: (row) => directionName(row.directionCode),
    },
    {
      key: 'interfaceCode',
      header: t.table.interfaceCode,
      width: '112px',
      render: (row) => <OneLine text={interfaceName(row.interfaceCode)} />,
    },
    {
      key: 'messageKey',
      header: t.table.messageKey,
      render: (row) => <OneLine text={documentNoOf(row)} />,
    },
    {
      key: 'statusCode',
      header: t.table.status,
      align: 'center',
      width: '104px',
      render: (row) => {
        const view = toStatusView(row, now);

        return (
          <Chip variant="status" size="sm" status={view.tone}>
            {view.label}
          </Chip>
        );
      },
    },
    {
      key: 'retryCount',
      header: t.table.retryCount,
      align: 'end',
      width: '112px',
      render: (row) => t.table.retryTimes(row.retryCount),
    },
    {
      key: 'createdAt',
      header: t.table.createdAt,
      align: 'center',
      width: '160px',
      render: (row) => orEmptyMark(formatDateTime(row.createdAt)),
    },
    {
      key: 'retry',
      header: t.table.retry,
      align: 'center',
      width: '88px',
      render: (row) => (
        <Button
          variant="outlined"
          size="sm"
          loading={retryingId === row.integrationMessageId}
          aria-label={t.actions.retryRow(messageTitleOf(row))}
          onClick={() => {
            onRetry(row);
          }}
        >
          {t.actions.retry}
        </Button>
      ),
    },
  ];
  const ordered = useColumnOrder('omf-mes:integration-sync:columns:messages:order', columns);

  if (isLoading) {
    return (
      <div role="status" aria-label={t.loading.messages}>
        <SkeletonText lines={3} />
      </div>
    );
  }

  const emptySlot = (): ReactNode => {
    if (!hasPeriod) {
      return <EmptyState size="sm" title={t.empty.noPeriodTitle} />;
    }

    if (isBeyondLast) {
      return (
        <EmptyState
          size="sm"
          live
          title={t.empty.beyondLastTitle}
          action={
            <Button variant="outlined" onClick={onFirstPage}>
              {t.actions.goFirstPage}
            </Button>
          }
        />
      );
    }

    return <EmptyState size="sm" live title={t.empty.noResultTitle} />;
  };

  return (
    <BoardTable
      label={t.panes.list}
      widthKey="omf-mes:integration-sync:columns:messages"
      minWidth="40rem"
      columns={ordered}
      rows={rows}
      getRowId={(row) => String(row.integrationMessageId)}
      pick={{
        columnKey: 'messageKey',
        label: (row) => t.detail.openAction(messageTitleOf(row)),
        currentId: openedId === null ? null : String(openedId),
        onPick: (row) => {
          onOpenDetail(row.integrationMessageId);
        },
        onUnpick: onCloseDetail,
      }}
      selectable
      selectedIds={selectedIds}
      onSelectionChange={onSelectionChange}
      empty={emptySlot()}
    />
  );
};
