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

import { CutHint } from '../../patterns/cut-hint';
import { ListTable } from '../../patterns/list-table';
import { PageNav, type PageNavMeta, type PageSize } from '../../patterns/page-nav';
import { statusWord } from '../../patterns/status-words';
import {
  approvalTypeLabelOf,
  REQUEST_STATUS_WORDS,
  requestStatusLabelOf,
  requestStatusToneOf,
} from './code-options';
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
      render: (row) => row.approvalRequestNo,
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
          {statusWord(REQUEST_STATUS_WORDS, row.statusCode, requestStatusLabelOf(row.statusCode))}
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
      render: (row) => (
        <CutHint className="cut-hint-text" text={row.reasonFirstLine}>
          {row.reasonFirstLine}
        </CutHint>
      ),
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
      <ListTable
        label={t.panes.list}
        storageKey="omf-mes:approval-inbox:list"
        className="approval-inbox-table"
        fitContent
        minWidth={rows.length === 0 ? undefined : `${String(WIDE_TABLE_MIN_WIDTH_PX)}px`}
        columns={columns}
        rows={sortByRequestedAt(rows, sort)}
        getRowId={(row) => String(row.approvalRequestId)}
        pick={{
          currentId: selectedRequestId === null ? null : String(selectedRequestId),
          onPick: (row) => {
            onSelect(row.approvalRequestId);
          },
        }}
        sort={sort}
        onSortChange={setSort}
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
