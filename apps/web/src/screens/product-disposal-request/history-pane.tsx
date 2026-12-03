import {
  Button,
  Chip,
  type ChipStatus,
  type Column,
  SearchInput,
  SkeletonText,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useState, type ReactNode } from 'react';

import { DateRangeFields } from '../../patterns/date-range-fields';
import { InfoTip } from '../../patterns/info-tip';
import { ListDetailWorkspace } from '../../patterns/list-detail-workspace';
import { lookupDisplayLabel, type LookupSource } from '../../patterns/lookup-display';
import { PageNav, type PageNavMeta } from '../../patterns/page-nav';
import type { StockScope } from '../../patterns/stock-scope';
import { approvalLabelOf, issueLabelOf } from './issue-panel';
import { IssueSelectionPanel } from './issue-selection-panel';
import {
  isActionableIssue,
  issueStateOf,
  type ApprovalStatusQuery,
  type IssueState,
} from './issue-state';
import {
  EMPTY_HISTORY_SEARCH,
  useDecisionsRequested,
  type IssueHistorySearch,
  type IssueHistoryView,
} from './queries';
import { IssueTable } from './issue-table';
import { formatDateTime, isProductDisposal, type IssueRow } from './types';

const t = messages.productDisposalRequest;

export interface HistoryPaneProps {
  /** 메뉴 범위 — 원천 칸을 「자재 폐기」 · 「제품 폐기」로 가른다(실검증 · 자재 메뉴에 「제품 폐기」가 섰다). */
  scope: StockScope;
  rows: readonly IssueRow[];
  page: PageNavMeta;
  onChangePage: (page: number) => void;
  /** 한 쪽 건수(10 · 20 · 50) · 출고일시 정렬 — 바꾸면 서버가 다시 준다. */
  view: IssueHistoryView;
  onChangeView: (view: IssueHistoryView) => void;
  /** 「⋯」(배치)를 둘 상자 — 조회 상자 위 오른쪽 줄([폐기 요청] 오른쪽). 아직 없으면(`null`) 그 자리에 잠깐 선다. */
  layoutTarget: HTMLElement | null;
  search: IssueHistorySearch;
  onSearch: (search: IssueHistorySearch) => void;
  selectedIds: readonly number[];
  isLoading: boolean;
  error: ReactNode;
  reasons: LookupSource;
  onSelect: (goodsIssueIds: number[]) => void;
  /** 보이는 전표마다의 결재 상태 — 결재 칸을 채운다. */
  approvalOf: (row: IssueRow) => ApprovalStatusQuery | null;
  /** 출고 · 상신 뒤. */
  onChanged: () => void;
}

/** 전표 번호 · 출고 기간 조회 상자(omf-all-around#395) — [조회]를 눌러야 건다. 다른 화면의 조회 상자와 같은 모양이다. */
const SearchBar = ({
  applied,
  onSearch,
}: {
  applied: IssueHistorySearch;
  onSearch: (search: IssueHistorySearch) => void;
}) => {
  const [draft, setDraft] = useState(applied);
  useEffect(() => setDraft(applied), [applied]);
  const isChanged = applied.q !== '' || applied.from !== '' || applied.to !== '';
  const submit = (): void => onSearch({ ...draft, q: draft.q.trim() });

  return (
    <form
      className="filter-bar"
      aria-label={t.search.label}
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      {/* 출고 시작일 · 종료일 · 전표 번호 차례(사용자 지시). */}
      <DateRangeFields
        from={draft.from}
        to={draft.to}
        clearable
        startLabel={t.search.from}
        endLabel={t.search.to}
        placeholder={messages.common.selectDate}
        onChange={(from, to) => setDraft((current) => ({ ...current, from, to }))}
      />
      <div className="field-cell filter-field-md disposal-history-q">
        <SearchInput
          label={t.search.q}
          placeholder={t.search.qPlaceholder}
          value={draft.q}
          clearLabel={messages.common.clear}
          onChange={(event) => setDraft((current) => ({ ...current, q: event.target.value }))}
          onSearch={submit}
          onClear={() => setDraft((current) => ({ ...current, q: '' }))}
        />
      </div>
      <div className="field-cell field-cell-unlabeled filter-actions-end">
        <div className="filter-actions">
          <Button type="submit">{t.search.submit}</Button>
          {isChanged && (
            <Button variant="outlined" onClick={() => onSearch(EMPTY_HISTORY_SEARCH)}>
              {t.search.reset}
            </Button>
          )}
        </div>
      </div>
    </form>
  );
};

/** 결재 칸 라벨 색 — 승인(출고 완료 포함)은 초록, 대기는 노랑, 반려 · 못 읽음은 빨강, 나머지는 회색. */
export const APPROVAL_TONE: Record<IssueState, ChipStatus> = {
  posted: 'success',
  approved: 'success',
  waiting: 'warning',
  rejected: 'error',
  failed: 'error',
  notSubmitted: 'idle',
  loading: 'idle',
  other: 'idle',
};

/**
 * [일괄 폐기] 팝업의 처리 이력 | 고른 전표의 결재 진행 · 다음 단추.
 *
 * 승인 · 반려는 여기 없다 — 결재함 몫이다. 결재 칸은 전표마다 결재 요청을 읽어 정한다(명세 6장).
 */
export const HistoryPane = ({
  scope,
  rows,
  page,
  onChangePage,
  view,
  onChangeView,
  layoutTarget,
  search,
  onSearch,
  selectedIds,
  isLoading,
  error,
  reasons,
  onSelect,
  approvalOf,
  onChanged,
}: HistoryPaneProps) => {
  /* 사유를 뺀 칸은 가운데 정렬(사용자 지시). */
  const columns: Column<IssueRow>[] = [
    {
      key: 'no',
      header: t.history.fields.no,
      width: '160px',
      align: 'center',
      render: (row) => row.goodsIssueNo,
    },
    {
      key: 'source',
      header: t.history.fields.source,
      width: '96px',
      align: 'center',
      render: (row) => (
        <Chip size="sm" status={isProductDisposal(row) ? 'info' : 'idle'}>
          {isProductDisposal(row)
            ? scope === 'material'
              ? t.history.sourceMaterial
              : t.history.sourceProduct
            : t.history.sourceOther}
        </Chip>
      ),
    },
    {
      key: 'issuedAt',
      header: t.history.fields.issuedAt,
      width: '160px',
      align: 'center',
      sortable: true,
      render: (row) => formatDateTime(row.issuedAt),
    },
    {
      key: 'approval',
      header: t.history.fields.approval,
      width: '96px',
      align: 'center',
      render: (row) => {
        const state = issueStateOf(row, approvalOf(row));
        return (
          <Chip size="sm" status={APPROVAL_TONE[state]}>
            {approvalLabelOf(state)}
          </Chip>
        );
      },
    },
    {
      key: 'status',
      header: t.tab.fields.issue,
      width: '96px',
      align: 'center',
      render: issueLabelOf,
    },
    {
      key: 'reason',
      header: t.history.fields.reason,
      render: (row) =>
        row.reasonCode === null
          ? messages.common.reference.unknown
          : lookupDisplayLabel(reasons, row.reasonCode),
    },
  ];

  const selected = rows.filter((row) => selectedIds.includes(row.goodsIssueId));
  /* 반려 전표는 그 판정을 이미 다시 요청했는지 읽어 가른다 — 다시 요청했으면 정보만 본다. */
  const decisions = useDecisionsRequested(
    rows
      .filter((row) => issueStateOf(row, approvalOf(row)) === 'rejected')
      .map((row) => row.sourceDocumentId),
  );

  const body =
    error !== null && error !== undefined ? (
      error
    ) : isLoading ? (
      <div role="status" aria-label={t.history.loading}>
        <SkeletonText lines={4} />
      </div>
    ) : (
      <>
        <IssueTable
          storageKey="omf-mes:product-disposal-request:columns:history"
          label={t.panes.history}
          columns={columns}
          rows={rows}
          selectedIds={selectedIds}
          isCheckable={(row) =>
            isActionableIssue(
              issueStateOf(row, approvalOf(row)),
              decisions.requestedOf(row.sourceDocumentId),
            )
          }
          onSelect={onSelect}
          emptyTitle={t.history.emptyTitle}
          sort={{
            key: 'issuedAt',
            direction: view.issuedAtOrder === 'asc' ? 'ascending' : 'descending',
          }}
          onSortChange={(next) =>
            onChangeView({
              ...view,
              /* 세 번째 누름(정렬 풀기)은 없다 — 서버 정렬이라 늘 한쪽이다. 반대 방향으로 돌린다. */
              issuedAtOrder:
                next === null
                  ? view.issuedAtOrder === 'asc'
                    ? 'desc'
                    : 'asc'
                  : next.direction === 'ascending'
                    ? 'asc'
                    : 'desc',
            })
          }
        />
        <PageNav
          meta={page}
          onChangePage={onChangePage}
          onChangeSize={(size) => onChangeView({ ...view, size })}
        />
      </>
    );

  return (
    <ListDetailWorkspace
      storageKey="omf-mes:disposal-batch:history"
      /* [일괄 폐기] 팝업(75rem) 안이라 종전 화면의 4:6 으로는 전표 번호 칸이 밀려난다 — 목록을 넓게 둔다. */
      initialRatio={0.68}
      /* 팝업 안 — 「⋯」(배치)를 뒤 화면 탭 줄로 보내지 않고 조회 상자 위 오른쪽 끝에 세운다(사용자 지시). */
      actionsTarget={layoutTarget}
      filter={{
        label: t.search.label,
        content: <SearchBar applied={search} onSearch={onSearch} />,
      }}
      list={{
        label: t.panes.history,
        title: t.search.listTitle,
        count: page.total,
        /* 체크 안내는 아이콘에 마우스를 올리면 뜬다(사용자 지시). */
        actions: <InfoTip text={t.tab.checkGuide} />,
        content: body,
      }}
      detail={{
        label: t.approval.title,
        content: (
          <IssueSelectionPanel
            issues={selected}
            approvalOf={approvalOf}
            onChanged={onChanged}
          />
        ),
      }}
    />
  );
};
