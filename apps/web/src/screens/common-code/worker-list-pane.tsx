import {
  Button,
  Checkbox,
  type Column,
  EmptyState,
  Icon,
  SearchInput,
  SkeletonText,
  Table,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useEffect, useState } from 'react';

import { useFitColumns } from '../../patterns/column-fit';
import { hasChangedFilters } from '../../patterns/filter-more';
import {
  FIT_PLACEHOLDER_CLASS,
  useFitPlaceholderWidth,
} from '../../patterns/fit-placeholder-width';
import { useColumnOrder } from '../../patterns/column-grip-order';
import { useColumnWidths } from '../../patterns/column-resize';
import { PageNav, type PageNavMeta } from '../../patterns/page-nav';
import { UsageName } from '../../patterns/usage-chip';
import { EMPTY_SCOPED_FILTERS } from './department-list-pane';
import { hasAnyScopedFilter, LIST_PAGE_SIZES, type ListPageSize } from './filters';
import type { PageView } from './pagination';
import { SelectField } from './select-field';
import type { ScopedFilters, SelectOption, Worker } from './types';

const t = messages.commonCode;

export interface WorkerListPaneProps {
  workers: Worker[];
  isLoading: boolean;
  appliedFilters: ScopedFilters;
  onApplyFilters: (next: ScopedFilters) => void;
  departmentOptions: SelectOption[];
  optionsNotice: ReactNode;
  pageView: PageView;
  pageMeta: PageNavMeta | null;
  onChangePage: (page: number) => void;
  onChangePageSize: (size: ListPageSize) => void;
  selectedWorkerId: number | null;
  onSelect: (workerId: number) => void;
  loadError: ReactNode;
  layout?: (parts: { filter: ReactNode; list: ReactNode }) => ReactNode;
}

export const WorkerListPane = ({
  workers,
  isLoading,
  appliedFilters,
  onApplyFilters,
  departmentOptions,
  optionsNotice,
  pageView,
  pageMeta,
  onChangePage,
  onChangePageSize,
  selectedWorkerId,
  onSelect,
  loadError,
  layout,
}: WorkerListPaneProps) => {
  const [draft, setDraft] = useState<ScopedFilters>(appliedFilters);
  const searchRef = useFitPlaceholderWidth(t.filters.workerSearchPlaceholder);
  const {
    q: appliedQ,
    scopeId: appliedScopeId,
    includeInactive: appliedIncludeInactive,
  } = appliedFilters;

  useEffect(() => {
    setDraft({ q: appliedQ, scopeId: appliedScopeId, includeInactive: appliedIncludeInactive });
  }, [appliedQ, appliedScopeId, appliedIncludeInactive]);

  const baseColumns: Column<Worker>[] = [
    {
      key: 'workerNo',
      header: t.worker.fields.workerNo,
      width: '140px',
      render: (row) => (
        <button
          type="button"
          className="users-roles-row-pick"
          aria-current={row.workerId === selectedWorkerId ? 'true' : undefined}
          onClick={() => onSelect(row.workerId)}
        >
          {row.workerNo}
        </button>
      ),
    },
    {
      key: 'workerName',
      header: t.worker.fields.workerName,
      render: (row) => <UsageName isActive={row.isActive}>{row.workerName}</UsageName>,
    },
  ];
  const ordered = useColumnOrder('omf-mes:common-code:columns:workers:order', baseColumns);
  const resizable = useColumnWidths('omf-mes:common-code:columns:workers', ordered);
  const fit = useFitColumns(resizable.columns);

  const emptySlot = ((): ReactNode => {
    if (pageView.isBeyondLast) {
      return (
        <EmptyState
          size="sm"
          live
          icon={
            <span className="inspection-standard-empty-icon">
              <Icon name="last_page" size={20} />
            </span>
          }
          title={t.empty.beyondLastTitle}
          description={t.empty.beyondLastDescription}
          action={
            <Button variant="outlined" onClick={() => onChangePage(1)}>
              {t.actions.goFirstPage}
            </Button>
          }
        />
      );
    }

    if (hasAnyScopedFilter(appliedFilters)) {
      return (
        <EmptyState
          size="sm"
          live
          icon={
            <span className="inspection-standard-empty-icon">
              <Icon name="search_off" size={20} />
            </span>
          }
          title={t.worker.empty.noMatchTitle}
          description={t.worker.empty.noMatchDescription}
          action={
            <Button variant="outlined" onClick={() => onApplyFilters(EMPTY_SCOPED_FILTERS)}>
              {messages.common.reset}
            </Button>
          }
        />
      );
    }

    return (
      <EmptyState
        size="sm"
        live
        icon={
          <span className="inspection-standard-empty-icon">
            <Icon name="badge" size={20} />
          </span>
        }
        title={t.worker.empty.noneTitle}
        description={t.worker.empty.noneDescription}
      />
    );
  })();

  const listSlot = (): ReactNode => {
    if (loadError !== null && loadError !== undefined) return loadError;

    if (isLoading) {
      return (
        <div role="status" aria-label={t.loading.workers}>
          <SkeletonText lines={3} />
        </div>
      );
    }

    return (
      <div
        ref={fit.ref}
        className="users-roles-list inspection-queue-table"
        style={resizable.style}
        onClick={(event) => {
          const target = event.target;
          if (!(target instanceof Element)) return;
          if (target.closest('button, a, input, select, textarea') !== null) return;
          target
            .closest('tbody tr')
            ?.querySelector<HTMLButtonElement>('.users-roles-row-pick')
            ?.click();
        }}
      >
        <Table
          density="compact"
          columns={fit.columns}
          rows={workers}
          getRowId={(row) => String(row.workerId)}
          empty={emptySlot}
        />
      </div>
    );
  };

  const isChanged = hasChangedFilters(EMPTY_SCOPED_FILTERS, draft, appliedFilters);

  const filter = (
    <>
      {optionsNotice}

      <div className="filter-bar common-code-filter">
        <SelectField
          label={t.filters.department}
          wide
          options={[{ value: '', label: t.filters.departmentAll }, ...departmentOptions]}
          value={draft.scopeId}
          onChange={(value) => setDraft((prev) => ({ ...prev, scopeId: value }))}
        />

        <SearchInput
          containerClassName={FIT_PLACEHOLDER_CLASS}
          label={t.filters.workerSearchLabel}
          placeholder={t.filters.workerSearchPlaceholder}
          ref={searchRef}
          value={draft.q}
          onChange={(event) => setDraft((prev) => ({ ...prev, q: event.target.value }))}
          onSearch={(value) => onApplyFilters({ ...draft, q: value })}
          clearLabel={messages.common.clear}
        />

        <div className="field-cell field-cell-unlabeled">
          <Checkbox
            checked={appliedFilters.includeInactive}
            onChange={(event) =>
              onApplyFilters({ ...appliedFilters, includeInactive: event.target.checked })
            }
          >
            {messages.common.includeInactive}
          </Checkbox>
        </div>

        <div className="filter-actions field-cell-unlabeled">
          <Button onClick={() => onApplyFilters(draft)}>{messages.common.search}</Button>
          {isChanged && (
            <Button
              variant="outlined"
              onClick={() => {
                setDraft(EMPTY_SCOPED_FILTERS);
                onApplyFilters(EMPTY_SCOPED_FILTERS);
              }}
            >
              {messages.common.reset}
            </Button>
          )}
        </div>
      </div>
    </>
  );

  const list = (
    <>
      <div className="users-roles-list-body">{listSlot()}</div>
      {pageMeta !== null && (loadError === null || loadError === undefined) && (
        <PageNav<ListPageSize>
          meta={pageMeta}
          sizes={LIST_PAGE_SIZES}
          buttonSize="md"
          onChangePage={onChangePage}
          onChangeSize={onChangePageSize}
        />
      )}
    </>
  );

  if (layout !== undefined) return layout({ filter, list });

  return (
    <section className="pane" aria-label={t.panes.worker}>
      {filter}
      {list}
    </section>
  );
};
