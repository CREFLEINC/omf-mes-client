import { Button, Chip, type Column, EmptyState, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { BoardTable } from '../../patterns/board-table';
import { PageNav, type PageNavMeta, type PageSize } from '../../patterns/page-nav';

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

export const PolicyStatusChip = ({ status }: { status: PolicyStatus }) => (
  <Chip variant="status" status={STATUS_CHIP[status]}>
    {t.board.status[status]}
  </Chip>
);

export interface PolicyListPaneProps {
  /** 이 쪽에 보일 줄(범위 조건과 쪽 나눔을 마친 것). */
  rows: OperationPolicy[];
  isLoading: boolean;
  /** 받은 것보다 서버 전체가 많으면(목록 잘림) 알린다. */
  truncated: { shown: number; total: number } | null;
  /** 조건을 걸어 비었는가 — 빈 안내를 가른다. */
  filtered: boolean;
  onResetFilters: () => void;
  lookups: ScopeLookups;
  /** 상태(예정 · 적용 중 · 종료)를 재는 오늘. 밖에서 받는다. */
  today: string;
  pageMeta: PageNavMeta;
  onChangePage: (page: number) => void;
  onChangePageSize: (size: PageSize) => void;
  selectedId: number | null;
  onPick: (policy: OperationPolicy) => void;
  onUnpick: () => void;
  loadError: ReactNode;
}

/**
 * 비율 정책 목록 — 줄을 고르면 오른쪽에 정책 상세가 선다(입고 관리 짜임 · 2026-12-11 안 A).
 * 줄 끝 [정책 종료] 열과 범위 글자 링크(수정 창)는 상세 머리로 옮겼고, 계산식 열은 상세 격자 표로 옮겼다.
 *
 * ⛔ 여기서 「무엇이 이기는가」를 판정하지 않는다 — 그 답은 서버가 준다([적용 확인] 창).
 */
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
        return <span title={target}>{target}</span>;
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
        <BoardTable
          label={t.board.listLabel}
          columns={columns}
          rows={rows}
          getRowId={(row) => String(row.operationPolicyId)}
          widthKey="omf-mes:shot-conversion:columns:v1"
          fit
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
