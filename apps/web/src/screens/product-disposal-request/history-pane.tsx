import { AlertBanner, Button, Chip, type Column, SkeletonText, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useState, type ReactNode } from 'react';

import { DateRangeFields } from '../../patterns/date-range-fields';
import { InfoTip } from '../../patterns/info-tip';
import { ListDetailWorkspace } from '../../patterns/list-detail-workspace';
import { lookupDisplayLabel, type LookupSource } from '../../patterns/lookup-display';
import { PageNav, type PageNavMeta } from '../../patterns/page-nav';
import { approvalLabelOf, IssuePanel, issueLabelOf } from './issue-panel';
import { issueStateOf, type ApprovalStatusQuery } from './issue-state';
import { EMPTY_HISTORY_SEARCH, type IssueHistorySearch } from './queries';
import { IssueTable } from './issue-table';
import { formatDateTime, isProductDisposal, type IssueRow } from './types';

const t = messages.productDisposalRequest;

export interface HistoryPaneProps {
  rows: readonly IssueRow[];
  page: PageNavMeta;
  onChangePage: (page: number) => void;
  search: IssueHistorySearch;
  onSearch: (search: IssueHistorySearch) => void;
  selectedId: number | null;
  isLoading: boolean;
  error: ReactNode;
  reasons: LookupSource;
  onSelect: (goodsIssueId: number | null) => void;
  /** 보이는 전표마다의 결재 상태 — 결재 칸을 채운다. */
  approvalOf: (row: IssueRow) => ApprovalStatusQuery | null;
  /** 출고 · 상신 뒤. */
  onChanged: () => void;
}

/** 전표 번호 · 출고 기간 검색 줄(omf-all-around#395) — [조회]를 눌러야 건다. */
const SearchBar = ({
  applied,
  onSearch,
}: {
  applied: IssueHistorySearch;
  onSearch: (search: IssueHistorySearch) => void;
}) => {
  const qId = useId();
  const [draft, setDraft] = useState(applied);
  useEffect(() => setDraft(applied), [applied]);
  const isChanged = applied.q !== '' || applied.from !== '' || applied.to !== '';

  return (
    <form
      className="filter-bar disposal-history-search"
      aria-label={t.search.label}
      onSubmit={(event) => {
        event.preventDefault();
        onSearch({ ...draft, q: draft.q.trim() });
      }}
    >
      <div className="field-cell">
        <label className="field-label" htmlFor={qId}>
          {t.search.q}
        </label>
        <TextField
          id={qId}
          value={draft.q}
          placeholder={t.search.qPlaceholder}
          onChange={(event) => setDraft((current) => ({ ...current, q: event.target.value }))}
        />
      </div>
      <DateRangeFields
        from={draft.from}
        to={draft.to}
        clearable
        startLabel={t.search.from}
        endLabel={t.search.to}
        onChange={(from, to) => setDraft((current) => ({ ...current, from, to }))}
      />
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

/**
 * [일괄 폐기] 팝업의 처리 이력 | 고른 전표의 결재 진행 · 다음 단추.
 *
 * 승인 · 반려는 여기 없다 — 결재함 몫이다. 결재 칸은 전표마다 결재 요청을 읽어 정한다(명세 6장).
 */
export const HistoryPane = ({
  rows,
  page,
  onChangePage,
  search,
  onSearch,
  selectedId,
  isLoading,
  error,
  reasons,
  onSelect,
  approvalOf,
  onChanged,
}: HistoryPaneProps) => {
  const columns: Column<IssueRow>[] = [
    { key: 'no', header: t.history.fields.no, width: '180px', render: (row) => row.goodsIssueNo },
    {
      key: 'source',
      header: t.history.fields.source,
      width: '96px',
      render: (row) => (
        <Chip status={isProductDisposal(row) ? 'info' : 'idle'}>
          {isProductDisposal(row) ? t.history.sourceProduct : t.history.sourceOther}
        </Chip>
      ),
    },
    {
      key: 'issuedAt',
      header: t.history.fields.issuedAt,
      width: '150px',
      render: (row) => formatDateTime(row.issuedAt),
    },
    {
      key: 'approval',
      header: t.history.fields.approval,
      width: '96px',
      render: (row) => approvalLabelOf(issueStateOf(row, approvalOf(row))),
    },
    {
      key: 'status',
      header: t.tab.fields.issue,
      width: '96px',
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

  const selected = rows.find((row) => row.goodsIssueId === selectedId) ?? null;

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
          selectedId={selectedId}
          onSelect={onSelect}
          emptyTitle={t.history.emptyTitle}
        />
        <PageNav meta={page} onChangePage={onChangePage} />
      </>
    );

  return (
    <ListDetailWorkspace
      storageKey="omf-mes:disposal-batch:history"
      /* [일괄 폐기] 팝업(75rem) 안이라 종전 화면의 4:6 으로는 전표 번호 칸이 밀려난다 — 목록을 넓게 둔다. */
      initialRatio={0.62}
      list={{
        label: t.panes.history,
        title: '',
        content: (
          <>
            <h2>
              <span className="info-label">
                {t.panes.history}
                <InfoTip text={t.history.mixedNotice} />
              </span>
            </h2>
            <SearchBar applied={search} onSearch={onSearch} />
            {body}
          </>
        ),
      }}
      detail={{
        label: t.approval.title,
        content: <IssuePanel issue={selected} onChanged={onChanged} />,
      }}
    />
  );
};
