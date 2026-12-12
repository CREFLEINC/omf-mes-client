import { Button, Chip, type Column, EmptyState, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { CutHint } from '../../patterns/cut-hint';
import { ListTable, useInListTable } from '../../patterns/list-table';
import { PageNav, type PageNavMeta, type PageSize } from '../../patterns/page-nav';
import type { StatusWord } from '../../patterns/status-words';

import {
  policyStatus,
  scopeLevelText,
  scopeTargetText,
  scopeText,
  type PolicyStatus,
  type ScopeLookups,
} from './scope';
import type { OperationPolicy } from './types';

const t = messages.shotConversion;

const STATUS_CHIP: Record<PolicyStatus, 'success' | 'warning' | 'idle'> = {
  active: 'success',
  planned: 'warning',
  ended: 'idle',
};

export const POLICY_STATUS_WORDS: Record<PolicyStatus, StatusWord> = {
  active: 'Live',
  planned: 'Planned',
  ended: 'Closed',
};

export const PolicyStatusChip = ({ status }: { status: PolicyStatus }) => {
  const inTable = useInListTable();

  return (
    <Chip variant="status" status={STATUS_CHIP[status]}>
      {inTable ? POLICY_STATUS_WORDS[status] : t.board.status[status]}
    </Chip>
  );
};

export interface PolicyListPaneProps {
  rows: OperationPolicy[];
  isLoading: boolean;
  truncated: { shown: number; total: number } | null;
  filtered: boolean;
  onResetFilters: () => void;
  lookups: ScopeLookups;
  today: string;
  pageMeta: PageNavMeta;
  onChangePage: (page: number) => void;
  onChangePageSize: (size: PageSize) => void;
  selectedId: number | null;
  onPick: (policy: OperationPolicy) => void;
  onUnpick: () => void;
  loadError: ReactNode;
}

export const PolicyListPane = ({
  rows,
  isLoading,
  truncated,
  filtered,
  onResetFilters,
  lookups,
  today,
  pageMeta,
  onChangePage,
  onChangePageSize,
  selectedId,
  onPick,
  onUnpick,
  loadError,
}: PolicyListPaneProps) => {
  const columns: Column<OperationPolicy>[] = [
    {
      key: 'status',
      header: t.board.columns.status,
      align: 'center',
      width: '84px',
      render: (row) => <PolicyStatusChip status={policyStatus(row, today)} />,
    },
    {
      key: 'scope',
      header: t.board.columns.scope,
      align: 'center',
      width: '76px',
      render: (row) => scopeLevelText(row),
    },
    {
      key: 'target',
      header: t.board.columns.target,
      width: '220px',
      render: (row) => {
        const target = scopeTargetText(row, lookups);
        return (
          <CutHint className="cut-hint-text" text={target}>
            {target}
          </CutHint>
        );
      },
    },
    {
      key: 'valueNumeric',
      header: t.board.columns.ratio,
      align: 'end',
      width: '72px',
      render: (row) => row.valueNumeric ?? t.fields.notRecorded,
    },
    {
      key: 'effectiveFrom',
      header: t.board.columns.effectiveFrom,
      align: 'center',
      width: '104px',
    },
    {
      key: 'effectiveTo',
      header: t.board.columns.effectiveTo,
      align: 'center',
      width: '104px',
      render: (row) => row.effectiveTo ?? '',
    },
  ];

  const emptySlot = filtered ? (
    <EmptyState
      size="sm"
      live
      title={t.ratioList.noMatchTitle}
      description={t.ratioList.noMatchDescription}
      action={
        <Button variant="outlined" onClick={onResetFilters}>
          {messages.common.reset}
        </Button>
      }
    />
  ) : (
    <EmptyState
      size="sm"
      live
      title={t.ratioList.emptyTitle}
      description={t.ratioList.emptyDescription}
    />
  );

  if (loadError !== null && loadError !== undefined) return <>{loadError}</>;

  if (isLoading) {
    return (
      <div role="status" aria-label={t.ratioList.loading}>
        <SkeletonText lines={3} />
      </div>
    );
  }

  return (
    <>
      {truncated !== null && (
        <p className="field-note" role="status">
          {t.ratioList.listTruncated(truncated.shown, truncated.total)}
        </p>
      )}
      {rows.length === 0 ? (
        <div className="shot-conversion-list-empty">{emptySlot}</div>
      ) : (
        <ListTable
          label={t.board.listLabel}
          storageKey="omf-mes:shot-conversion:columns:v1"
          scrollX={false}
          columns={columns}
          rows={rows}
          getRowId={(row) => String(row.operationPolicyId)}
          pick={{
            columnKey: 'scope',
            label: (row) => t.board.pick(scopeText(row, lookups)),
            currentId: selectedId === null ? null : String(selectedId),
            onPick,
            onUnpick,
          }}
          empty={emptySlot}
        />
      )}
      <PageNav
        meta={pageMeta}
        buttonSize="md"
        onChangePage={onChangePage}
        onChangeSize={onChangePageSize}
      />
    </>
  );
};
