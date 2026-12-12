import {
  AlertBanner,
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

import { UsageName } from '../../patterns/usage-chip';
import { ORPHAN_GROUP_KEY, groupKeyOf, hasDeepHierarchy } from './department-hierarchy';
import { useFitColumns } from '../../patterns/column-fit';
import { hasChangedFilters } from '../../patterns/filter-more';
import {
  FIT_PLACEHOLDER_CLASS,
  useFitPlaceholderWidth,
} from '../../patterns/fit-placeholder-width';
import { useColumnOrder } from '../../patterns/column-grip-order';
import { useColumnWidths } from '../../patterns/column-resize';
import { PageNav, type PageNavMeta } from '../../patterns/page-nav';
import { hasAnyScopedFilter, LIST_PAGE_SIZES, type ListPageSize } from './filters';
import type { PageView } from './pagination';
import { SelectField } from './select-field';
import type { DepartmentRow, ScopedFilters, SelectOption } from './types';

const t = messages.commonCode;

export const EMPTY_SCOPED_FILTERS: ScopedFilters = { q: '', scopeId: '', includeInactive: false };

export interface DepartmentListPaneProps {
  rows: DepartmentRow[];
  byId: ReadonlyMap<number, DepartmentRow>;
  isLoading: boolean;
  appliedFilters: ScopedFilters;
  onApplyFilters: (next: ScopedFilters) => void;
  businessUnitOptions: SelectOption[];
  optionsNotice: ReactNode;
  pageView: PageView;
  pageMeta: PageNavMeta | null;
  onChangePage: (page: number) => void;
  onChangePageSize: (size: ListPageSize) => void;
  selectedDepartmentId: number | null;
  onSelect: (departmentId: number) => void;
  loadError: ReactNode;
  layout?: (parts: { filter: ReactNode; list: ReactNode }) => ReactNode;
}

export const DepartmentListPane = ({
  rows,
  byId,
  isLoading,
  appliedFilters,
  onApplyFilters,
  businessUnitOptions,
  optionsNotice,
  pageView,
  pageMeta,
  onChangePage,
  onChangePageSize,
  selectedDepartmentId,
  onSelect,
  loadError,
  layout,
}: DepartmentListPaneProps) => {
  const [draft, setDraft] = useState<ScopedFilters>(appliedFilters);
  const searchRef = useFitPlaceholderWidth(t.filters.departmentSearchPlaceholder);
  const {
    q: appliedQ,
    scopeId: appliedScopeId,
    includeInactive: appliedIncludeInactive,
  } = appliedFilters;

  useEffect(() => {
    setDraft({ q: appliedQ, scopeId: appliedScopeId, includeInactive: appliedIncludeInactive });
  }, [appliedQ, appliedScopeId, appliedIncludeInactive]);

  const groupLabel = (groupKey: string): string => {
    if (groupKey === ORPHAN_GROUP_KEY) return t.department.groupHeaderOrphan;

    const head = byId.get(Number(groupKey));
    return head === undefined
      ? groupKey
      : t.department.values.groupHeader(head.departmentCode, head.departmentName);
  };

  const baseColumns: Column<DepartmentRow>[] = [
    {
      key: 'departmentCode',
      header: t.department.fields.departmentCode,
      width: '160px',
      render: (row) => (
        <button
          type="button"
          className="users-roles-row-pick"
          aria-current={row.departmentId === selectedDepartmentId ? 'true' : undefined}
          onClick={() => onSelect(row.departmentId)}
        >
          {row.departmentCode}
        </button>
      ),
    },
    {
      key: 'departmentName',
      header: t.department.fields.departmentName,
      render: (row) => <UsageName isActive={row.isActive}>{row.departmentName}</UsageName>,
    },
  ];
  const ordered = useColumnOrder('omf-mes:common-code:columns:departments:order', baseColumns);
  const resizable = useColumnWidths('omf-mes:common-code:columns:departments', ordered);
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
          title={t.department.empty.noMatchTitle}
          description={t.department.empty.noMatchDescription}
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
            <Icon name="apartment" size={20} />
          </span>
        }
        title={t.department.empty.noneTitle}
        description={t.department.empty.noneDescription}
      />
    );
  })();

  const listSlot = (): ReactNode => {
    if (loadError !== null && loadError !== undefined) return loadError;

    if (isLoading) {
      return (
        <div role="status" aria-label={t.loading.departments}>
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
          rows={rows}
          getRowId={(row) => String(row.departmentId)}
          groupBy={(row) => groupKeyOf(row, byId)}
          renderGroupHeader={(groupKey) => groupLabel(groupKey)}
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
          label={t.filters.businessUnit}
          wide
          options={[{ value: '', label: t.filters.businessUnitAll }, ...businessUnitOptions]}
          value={draft.scopeId}
          onChange={(value) => setDraft((prev) => ({ ...prev, scopeId: value }))}
        />

        <SearchInput
          containerClassName={FIT_PLACEHOLDER_CLASS}
          label={t.filters.departmentSearchLabel}
          placeholder={t.filters.departmentSearchPlaceholder}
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
      {hasDeepHierarchy(rows, byId) && (
        <div className="banner-slot">
          <AlertBanner variant="info">{t.department.notices.deepHierarchy}</AlertBanner>
        </div>
      )}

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
    <section className="pane" aria-label={t.panes.department}>
      {filter}
      {list}
    </section>
  );
};
