import {
  Button,
  Chip,
  type Column,
  EmptyState,
  SkeletonText,
  type SortState,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useState } from 'react';

import { ManagedTable } from '../../patterns/managed-table';
import { PageNav, type PageNavMeta, type PageSize } from '../../patterns/page-nav';
import { approvalTypeLabelOf, requestStatusLabelOf, requestStatusToneOf } from './code-options';
import type { PageView } from './pagination';
import type { RequestRow } from './types';

const t = messages.approvalInbox;

export const REQUEST_COLUMN_WIDTH = {
  approvalRequestNo: '160px',
  approvalTypeCode: '120px',
  status: '96px',
  requester: '96px',
  requestedAt: '160px',
} as const;

export const REASON_COLUMN_BUDGET_PX = 296;

export const WIDE_TABLE_MIN_WIDTH_PX = 928;

export interface RequestListPaneProps {
  rows: RequestRow[];
  isLoading: boolean;
  pageView: PageView;
  pageMeta: PageNavMeta;
  onChangePage: (page: number) => void;
  onChangeSize: (size: PageSize) => void;
  selectedRequestId: number | null;
  onSelect: (approvalRequestId: number) => void;
  loadError: ReactNode;
}

export const RequestListPane = ({
  rows,
  isLoading,
  pageView,
  pageMeta,
  onChangePage,
  onChangeSize,
  selectedRequestId,
  onSelect,
  loadError,
}: RequestListPaneProps) => {
  const [sort, setSort] = useState<SortState | null>(null);

  const columns: Column<RequestRow>[] = [
    {
      key: 'approvalRequestNo',
      header: t.fields.approvalRequestNo,
      width: REQUEST_COLUMN_WIDTH.approvalRequestNo,
      render: (row) => (
        <span data-selected={row.approvalRequestId === selectedRequestId ? 'true' : undefined}>
          {row.approvalRequestNo}
        </span>
      ),
    },
    {
      key: 'approvalTypeCode',
      header: t.fields.approvalTypeCode,
      align: 'center',
      width: REQUEST_COLUMN_WIDTH.approvalTypeCode,
      render: (row) => approvalTypeLabelOf(row.approvalTypeCode),
    },
    {
      key: 'status',
      header: t.fields.status,
      align: 'center',
      width: REQUEST_COLUMN_WIDTH.status,
      render: (row) => (
        <Chip variant="status" size="sm" status={requestStatusToneOf(row.statusCode)}>
          {requestStatusLabelOf(row.statusCode)}
        </Chip>
      ),
    },
    {
      key: 'requester',
      header: t.fields.requestedByName,
      width: REQUEST_COLUMN_WIDTH.requester,
      render: (row) => row.requesterName,
    },
    {
      key: 'requestedAt',
      header: t.fields.requestedAt,
      align: 'center',
      sortable: true,
      width: REQUEST_COLUMN_WIDTH.requestedAt,
      render: (row) => row.requestedAtText,
    },
    {
      key: 'reason',
      header: t.fields.reason,
      render: (row) => <span className="approval-inbox-reason-text">{row.reasonFirstLine}</span>,
    },
  ];

  const emptySlot: ReactNode = pageView.isBeyondLast ? (
    <EmptyState
      size="sm"
      live
      title={t.empty.beyondLastTitle}
      description={t.empty.beyondLastDescription}
      action={
        <Button
          variant="outlined"
          onClick={() => {
            onChangePage(1);
          }}
        >
          {t.actions.goFirstPage}
        </Button>
      }
    />
  ) : (
    <EmptyState
      size="sm"
      live
      title={t.empty.noResultTitle}
      description={t.empty.noResultDescription}
    />
  );

  if (loadError !== null && loadError !== undefined) return <>{loadError}</>;

  if (isLoading) {
    return (
      <div role="status" aria-label={t.loading.list}>
        <SkeletonText lines={3} />
      </div>
    );
  }

  return (
    <>
      <ManagedTable
        storageKey="omf-mes:approval-inbox:list"
        scrollX
        className={
          rows.length === 0
            ? 'approval-inbox-table approval-inbox-table-empty'
            : 'approval-inbox-table'
        }
        columns={columns}
        rows={sortByRequestedAt(rows, sort)}
        sort={sort}
        onSortChange={setSort}
        getRowId={(row) => String(row.approvalRequestId)}
        caption={t.panes.list}
        onRowClick={(row) => {
          onSelect(row.approvalRequestId);
        }}
        empty={emptySlot}
      />
      {pageMeta.total > 0 && (
        <PageNav
          buttonSize="md"
          meta={pageMeta}
          onChangePage={onChangePage}
          onChangeSize={onChangeSize}
        />
      )}
    </>
  );
};

const sortByRequestedAt = (rows: RequestRow[], sort: SortState | null): RequestRow[] => {
  if (sort?.key !== 'requestedAt') return rows;
  const sign = sort.direction === 'ascending' ? 1 : -1;

  return [...rows].sort((a, b) => sign * a.requestedAtText.localeCompare(b.requestedAtText));
};
