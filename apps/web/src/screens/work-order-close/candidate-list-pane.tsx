import { Checkbox, Chip, type Column, EmptyState, SkeletonText, Table } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { CutHint } from '../../patterns/cut-hint';
import { ROW_PICK_CLASS, rowPickHandlers } from '../../patterns/row-pick';
import { splitCodeName } from '../../patterns/split-code-name';
import { PageNav } from '../work-order/page-nav';
import type { WorkOrderPageView } from '../work-order/pagination';
import type { ConsumptionBlockCode } from './queries';

const t = messages.workOrderClose.candidateList;

export interface WorkOrderCloseCandidateRow {
  workOrderId: number;
  workOrderNo: string;
  /** 계획 시작 일시(공장 시각). 없으면 빈 칸. */
  plannedStartLabel: string;
  itemLabel: string | null;
  statusLabel: string;
  quantityLabel: string;
  goodQtyLabel: string;
  achievementLabel: string;
  judgmentLabel: string;
  /** 판정 코드 — 일괄 마감 체크 칸이 쓴다. 실적을 모르면 null(체크할 수 없다). */
  judgmentCode?: 'NORMAL' | 'UNDER' | 'OVER' | null;
  /** 마감된 줄의 최종 마감 칩(피처 017) — 마감이 아니거나 모르면 없다. */
  finalizeChip?: 'FINALIZED' | 'NOT_FINALIZED';
  /** 최종 마감 전 줄의 소모 까닭 칩(피처 020 시안 ①) — 서버가 까닭을 실을 때만. 있으면 「최종 마감 전」 칩 대신. */
  consumptionChip?: ConsumptionBlockCode;
}

export interface WorkOrderCloseCandidateListPaneProps {
  rows: WorkOrderCloseCandidateRow[];
  selectedWorkOrderId: number | null;
  isLoading: boolean;
  loadError: ReactNode;
  page: WorkOrderPageView;
  onSelect: (workOrderId: number) => void;
  onChangePage: (page: number) => void;
  /** 쪽 크기 — 주면 쪽 이동 줄에 「N건 ▾」를 그린다(#360). */
  pageSizes?: readonly number[];
  onChangePageSize?: (size: number) => void;
  variant?: 'close' | 'closed' | 'notFinalized' | 'consumptionMismatch';
  /** 목록 맨 위 제목 줄(「이름 · 건수 · 목록 접기」 · #350). 화면이 `PaneListHead` 로 넘긴다 — 없으면 종전 제목. */
  head?: ReactNode;
  /** 계획 시작 정렬 방향과 머리 누름(사용자 결정 2026-12-10). 주면 계획 시작 머리로 오래된순 · 최신순을 바꾼다. */
  plannedStartSort?: { direction: 'asc' | 'desc'; onToggle: () => void };
  /** 일괄 마감 체크(사용자 결정 2026-12-10 안 B). 주면 맨 앞에 체크 칸 열이 생긴다. */
  check?: {
    checkedIds: ReadonlySet<number>;
    onToggle: (row: WorkOrderCloseCandidateRow, checked: boolean) => void;
    onToggleAll: (rows: readonly WorkOrderCloseCandidateRow[], checked: boolean) => void;
  };
}

/** 판정을 아는 줄만 일괄 마감에 넣을 수 있다. */
export const isBatchCheckable = (row: WorkOrderCloseCandidateRow): boolean =>
  row.judgmentCode !== undefined && row.judgmentCode !== null;

const itemLabel = (value: WorkOrderCloseCandidateRow['itemLabel']): string =>
  value === null || value.trim() === '' ? t.values.missingItem : value;

export const WorkOrderCloseCandidateListPane = ({
  rows,
  selectedWorkOrderId,
  isLoading,
  loadError,
  page,
  onSelect,
  onChangePage,
  pageSizes,
  onChangePageSize,
  variant = 'close',
  head,
  check,
  plannedStartSort,
}: WorkOrderCloseCandidateListPaneProps) => {
  const copy =
    variant === 'closed'
      ? messages.workOrderClose.closedCandidateList
      : variant === 'notFinalized'
        ? messages.workOrderClose.notFinalizedCandidateList
        : variant === 'consumptionMismatch'
          ? messages.workOrderClose.consumptionMismatchCandidateList
          : t;
  const batch = messages.workOrderClose.batch;
  const checkableRows = rows.filter(isBatchCheckable);
  const checkedOnPage = checkableRows.filter((row) => check?.checkedIds.has(row.workOrderId));
  const checkColumn: Column<WorkOrderCloseCandidateRow>[] =
    check === undefined
      ? []
      : [
          {
            key: 'check',
            align: 'center',
            header: (
              <Checkbox
                aria-label={batch.checkAll}
                checked={checkableRows.length > 0 && checkedOnPage.length === checkableRows.length}
                indeterminate={
                  checkedOnPage.length > 0 && checkedOnPage.length < checkableRows.length
                }
                disabled={checkableRows.length === 0}
                onChange={(event) => check.onToggleAll(checkableRows, event.target.checked)}
              />
            ),
            render: (row) => (
              <Checkbox
                aria-label={batch.check(row.workOrderNo)}
                checked={check.checkedIds.has(row.workOrderId)}
                disabled={!isBatchCheckable(row)}
                onChange={(event) => check.onToggle(row, event.target.checked)}
              />
            ),
          },
        ];
  const columns: Column<WorkOrderCloseCandidateRow>[] = [
    ...checkColumn,
    /*
     * 첫 열은 계획 시작(사용자 지시 2026-12-10). MES W/O 번호 열은 뺐고, 줄 고르기 단추는 이 칸이 맡는다(보조기기에는
     * 「{번호} 선택」으로 읽힌다).
     */
    {
      key: 'plannedStart',
      header: t.fields.plannedStart,
      align: 'center',
      sortable: plannedStartSort !== undefined,
      render: (row) => (
        <button
          type="button"
          className={`link-cell ${ROW_PICK_CLASS}`}
          aria-label={t.actions.select(row.workOrderNo)}
          aria-current={selectedWorkOrderId === row.workOrderId ? true : undefined}
          onClick={() => {
            onSelect(row.workOrderId);
          }}
        >
          {row.plannedStartLabel}
        </button>
      ),
    },
    /* 품목코드 · 품목명은 두 열(사용자 지시 2026-11-24). */
    {
      key: 'item',
      header: t.fields.itemCode,
      render: (row) => splitCodeName(itemLabel(row.itemLabel), t.values.unknown).code,
    },
    {
      key: 'itemName',
      header: t.fields.itemName,
      /* 한 행 한 줄(사용자 지시 2026-12-10) — 긴 품목명은 말줄임, 잘리면 커서를 올려 전체를 본다. */
      render: (row) => {
        const name = splitCodeName(itemLabel(row.itemLabel), t.values.unknown).name;
        return (
          <CutHint className="cut-hint-text work-order-close-list-item-name" text={name}>
            {name}
          </CutHint>
        );
      },
    },
    {
      key: 'statusLabel',
      header: t.fields.status,
      align: 'center',
      render: (row) =>
        row.finalizeChip === undefined ? (
          row.statusLabel
        ) : (
          <span className="work-order-close-status-cell">
            {row.statusLabel}
            {row.consumptionChip !== undefined && row.finalizeChip === 'NOT_FINALIZED' ? (
              <Chip
                variant="status"
                size="sm"
                status={row.consumptionChip === 'CONSUMPTION_MISMATCH' ? 'error' : 'warning'}
              >
                {t.consumptionChips[row.consumptionChip]}
              </Chip>
            ) : (
              <Chip
                variant="status"
                size="sm"
                status={row.finalizeChip === 'FINALIZED' ? 'idle' : 'warning'}
              >
                {row.finalizeChip === 'FINALIZED'
                  ? t.finalizeChips.finalized
                  : t.finalizeChips.notFinalized}
              </Chip>
            )}
          </span>
        ),
    },
    { key: 'quantityLabel', header: t.fields.quantity, align: 'end' },
    { key: 'goodQtyLabel', header: t.fields.goodQty, align: 'end' },
    { key: 'achievementLabel', header: t.fields.achievementRate, align: 'end' },
    { key: 'judgmentLabel', header: t.fields.judgment, align: 'center' },
  ];

  if (loadError !== null && loadError !== undefined) {
    return (
      <section className="pane" aria-label={copy.pane}>
        {head}
        {loadError}
      </section>
    );
  }

  if (isLoading) {
    return (
      <section className="pane" aria-label={copy.pane}>
        {head}
        <div role="status" aria-label={copy.loading}>
          <SkeletonText lines={3} />
        </div>
      </section>
    );
  }

  return (
    <section className="pane work-order-close-list-pane" aria-label={copy.pane}>
      {head ?? <h2 className="pane-title">{copy.pane}</h2>}
      <div className="wide-table work-order-close-table" {...rowPickHandlers}>
        <Table
          density="compact"
          caption={<span className="work-order-close-table-caption">{copy.pane}</span>}
          columns={columns}
          rows={rows}
          getRowId={(row) => String(row.workOrderId)}
          sort={
            plannedStartSort === undefined
              ? null
              : {
                  key: 'plannedStart',
                  direction: plannedStartSort.direction === 'desc' ? 'descending' : 'ascending',
                }
          }
          /* 정렬 열은 하나라 누를 때마다 뒤집는다 — DS 표의 「정렬 없음」(null)도 뒤집기로 받는다. */
          onSortChange={() => plannedStartSort?.onToggle()}
          empty={
            <EmptyState
              size="sm"
              live
              title={page.isBeyondLast ? copy.empty.beyondTitle : copy.empty.title}
              description={
                page.isBeyondLast ? copy.empty.beyondDescription : copy.empty.description
              }
            />
          }
        />
      </div>
      <PageNav
        view={page}
        onChange={onChangePage}
        sizes={pageSizes}
        onChangeSize={onChangePageSize}
      />
    </section>
  );
};
