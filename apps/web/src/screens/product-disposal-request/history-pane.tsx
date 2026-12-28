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
  scope: StockScope;
  rows: readonly IssueRow[];
  page: PageNavMeta;
  onChangePage: (page: number) => void;
  view: IssueHistoryView;
  onChangeView: (view: IssueHistoryView) => void;
  layoutTarget: HTMLElement | null;
  search: IssueHistorySearch;
  onSearch: (search: IssueHistorySearch) => void;
  selectedIds: readonly number[];
  isLoading: boolean;
  error: ReactNode;
  reasons: LookupSource;
  onSelect: (goodsIssueIds: number[]) => void;
  approvalOf: (row: IssueRow) => ApprovalStatusQuery | null;
  onChanged: () => void;
}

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
      initialRatio={0.68}
      actionsTarget={layoutTarget}
      filter={{
        label: t.search.label,
        content: <SearchBar applied={search} onSearch={onSearch} />,
      }}
      list={{
        label: t.panes.history,
        title: t.search.listTitle,
        count: page.total,
        actions: <InfoTip text={t.tab.checkGuide} />,
        content: body,
      }}
      detail={{
        label: t.approval.title,
        content: (
          <IssueSelectionPanel issues={selected} approvalOf={approvalOf} onChanged={onChanged} />
        ),
      }}
    />
  );
};
