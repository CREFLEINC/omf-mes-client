import { Button, type Column, EmptyState, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { ListTable } from '../../patterns/list-table';
import { SERVER_STATUS_WORDS, type StatusWord, statusWord } from '../../patterns/status-words';
import { readSubmission } from './approval-progress';
import { describeReference, toReference, type ReferenceSource } from './lookups';
import { formatDateTime, type IssueView } from './types';

const t = messages.disposalIssue;

export const HISTORY_TABLE_MIN_WIDTH_PX = 928;

export interface GiColumnsInput {
  selectedIssueId: number | null;
  warehouseLookup: ReferenceSource;
  isLocked?: boolean;
  onToggleSelect: (goodsIssueId: number) => void;
}

export const buildGiColumns = ({
  warehouseLookup,
}: Pick<GiColumnsInput, 'warehouseLookup'>): Column<IssueView>[] => [
  {
    key: 'goodsIssueNo',
    header: t.historyTable.goodsIssueNo,
    width: '168px',
    render: (row) => (
      <>
        {row.goodsIssueNo}
        {readSubmission(row.approvalRequestId).kind === 'notSubmitted' && (
          <span className="field-note">{'Open' satisfies StatusWord}</span>
        )}
      </>
    ),
  },
  {
    key: 'warehouse',
    header: t.historyTable.warehouse,
    render: (row) => describeReference(toReference(warehouseLookup, row.sourceWarehouseId)),
  },
  {
    key: 'reasonCode',
    header: t.historyTable.reason,
    width: '128px',
    render: (row) => row.reasonCode ?? t.values.noReasonCode,
  },
  {
    key: 'issuedAt',
    align: 'center',
    header: t.historyTable.issuedAt,
    width: '168px',
    render: (row) => formatDateTime(row.issuedAt),
  },
  {
    key: 'statusCode',
    align: 'center',
    header: t.historyTable.status,
    width: '128px',
    render: (row) =>
      statusWord(SERVER_STATUS_WORDS.LOGISTICS_DOCUMENT_STATUS, row.statusCode, row.statusCode),
  },
];

export interface GiTableProps extends GiColumnsInput {
  rows: IssueView[];
  isLoading: boolean;
  isBeyondLast: boolean;
  onFirstPage: () => void;
  onRetryReferences: () => void;
}

export const GiTable = ({
  rows,
  isLoading,
  isBeyondLast,
  selectedIssueId,
  warehouseLookup,
  isLocked = false,
  onFirstPage,
  onToggleSelect,
  onRetryReferences,
}: GiTableProps) => {
  const columns = buildGiColumns({ warehouseLookup });

  if (isLoading) {
    return (
      <div role="status" aria-label={t.loading.goodsIssues}>
        <SkeletonText lines={3} />
      </div>
    );
  }

  const emptySlot = (): ReactNode =>
    isBeyondLast ? (
      <EmptyState
        size="sm"
        live
        title={t.empty.historyBeyondLastTitle}
        description={t.empty.historyBeyondLastDescription}
        action={
          <Button variant="outlined" disabled={isLocked} onClick={onFirstPage}>
            {t.actions.goFirstPage}
          </Button>
        }
      />
    ) : (
      <EmptyState
        size="sm"
        live
        title={t.empty.historyNoResultTitle}
        description={t.empty.historyNoResultDescription}
      />
    );

  return (
    <>
      <ListTable
        label={t.panes.historyList}
        storageKey="omf-mes:disposal-issue:columns:issues"
        minWidth={`${String(HISTORY_TABLE_MIN_WIDTH_PX)}px`}
        columns={columns}
        rows={rows}
        getRowId={(row) => String(row.goodsIssueId)}
        pick={{
          columnKey: 'goodsIssueNo',
          label: (row) =>
            row.goodsIssueId === selectedIssueId
              ? t.actions.deselectIssueRow(row.goodsIssueNo)
              : t.actions.selectIssueRow(row.goodsIssueNo),
          currentId: selectedIssueId === null ? null : String(selectedIssueId),
          onPick: (row) => {
            if (!isLocked) onToggleSelect(row.goodsIssueId);
          },
          onUnpick: () => {
            if (!isLocked && selectedIssueId !== null) onToggleSelect(selectedIssueId);
          },
        }}
        empty={emptySlot()}
      />

      {warehouseLookup.isError && (
        <div className="field-cell">
          <span className="field-note">{t.reasons.referencesFailed}</span>
          <Button variant="outlined" size="sm" disabled={isLocked} onClick={onRetryReferences}>
            {messages.common.retry}
          </Button>
        </div>
      )}
    </>
  );
};
