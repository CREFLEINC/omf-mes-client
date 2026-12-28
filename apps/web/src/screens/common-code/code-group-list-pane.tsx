import {
  AlertBanner,
  Button,
  Checkbox,
  type Column,
  EmptyState,
  Icon,
  SearchInput,
  SkeletonText,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useEffect, useState } from 'react';

import { CutHint } from '../../patterns/cut-hint';
import { hasChangedFilters } from '../../patterns/filter-more';
import {
  FIT_PLACEHOLDER_CLASS,
  useFitPlaceholderWidth,
} from '../../patterns/fit-placeholder-width';
import { ListTable } from '../../patterns/list-table';
import { PageNav, type PageNavMeta } from '../../patterns/page-nav';
import { UsageName } from '../../patterns/usage-chip';
import { hasAnyFilter, LIST_PAGE_SIZES, type ListPageSize } from './filters';
import type { PageView } from './pagination';
import type { CodeGroup, CodeGroupFilters } from './types';

/** 베트남어 화면은 그룹 코드 번역표를 쓰고, 없으면 등록 이름(omf-all-around#501). */
const groupLabel = (row: { groupCode: string; groupName: string }): string =>
  messages.codeGroupNames[row.groupCode] ?? row.groupName;

const t = messages.commonCode;

export const EMPTY_CODE_GROUP_FILTERS: CodeGroupFilters = { q: '', includeInactive: false };

export interface CodeGroupListPaneProps {
  codeGroups: CodeGroup[];
  isLoading: boolean;
  appliedFilters: CodeGroupFilters;
  onApplyFilters: (next: CodeGroupFilters) => void;
  pageView: PageView;
  pageMeta: PageNavMeta | null;
  onChangePage: (page: number) => void;
  onChangePageSize: (size: ListPageSize) => void;
  selectedCodeGroupId: number | null;
  onSelect: (codeGroupId: number) => void;
  loadError: ReactNode;
  layout?: (parts: { filter: ReactNode; list: ReactNode }) => ReactNode;
}

export const CodeGroupListPane = ({
  codeGroups,
  isLoading,
  appliedFilters,
  onApplyFilters,
  pageView,
  pageMeta,
  onChangePage,
  onChangePageSize,
  selectedCodeGroupId,
  onSelect,
  loadError,
  layout,
}: CodeGroupListPaneProps) => {
  const [draft, setDraft] = useState<CodeGroupFilters>(appliedFilters);
  const searchRef = useFitPlaceholderWidth(t.filters.codeGroupSearchPlaceholder);
  const { q: appliedQ, includeInactive: appliedIncludeInactive } = appliedFilters;

  useEffect(() => {
    setDraft({ q: appliedQ, includeInactive: appliedIncludeInactive });
  }, [appliedQ, appliedIncludeInactive]);

  const columns: Column<CodeGroup>[] = [
    {
      key: 'groupCode',
      header: t.codeGroup.fields.groupCode,
      width: '160px',
      align: 'center',
      render: (row) => (
        <CutHint className="cut-hint-text" text={row.groupCode}>
          {row.groupCode}
        </CutHint>
      ),
    },
    {
      key: 'groupName',
      header: t.codeGroup.fields.groupName,
      render: (row) => (
        <UsageName isActive={row.isActive}>
          <CutHint className="cut-hint-text" text={groupLabel(row)}>
            {groupLabel(row)}
          </CutHint>
        </UsageName>
      ),
    },
  ];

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

    if (hasAnyFilter(appliedFilters)) {
      return (
        <EmptyState
          size="sm"
          live
          icon={
            <span className="inspection-standard-empty-icon">
              <Icon name="search_off" size={20} />
            </span>
          }
          title={t.codeGroup.empty.noMatchTitle}
          description={t.codeGroup.empty.noMatchDescription}
          action={
            <Button variant="outlined" onClick={() => onApplyFilters(EMPTY_CODE_GROUP_FILTERS)}>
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
            <Icon name="folder_open" size={20} />
          </span>
        }
        title={t.codeGroup.empty.noneTitle}
        description={t.codeGroup.empty.noneDescription}
      />
    );
  })();

  const listSlot = (): ReactNode => {
    if (loadError !== null && loadError !== undefined) return loadError;

    if (isLoading) {
      return (
        <div role="status" aria-label={t.loading.codeGroups}>
          <SkeletonText lines={3} />
        </div>
      );
    }

    return (
      <ListTable
        label={t.panes.codeGroup}
        storageKey="omf-mes:common-code:columns:code-groups"
        scrollX={false}
        orderKey="omf-mes:common-code:columns:code-groups:order"
        columns={columns}
        rows={codeGroups}
        getRowId={(row) => String(row.codeGroupId)}
        pick={{
          currentId: selectedCodeGroupId === null ? null : String(selectedCodeGroupId),
          onPick: (row) => onSelect(row.codeGroupId),
        }}
        empty={emptySlot}
      />
    );
  };

  const isChanged = hasChangedFilters(EMPTY_CODE_GROUP_FILTERS, draft, appliedFilters);

  const filter = (
    <>
      <div className="filter-bar common-code-filter">
        <SearchInput
          containerClassName={FIT_PLACEHOLDER_CLASS}
          label={t.filters.codeGroupSearchLabel}
          placeholder={t.filters.codeGroupSearchPlaceholder}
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
                setDraft(EMPTY_CODE_GROUP_FILTERS);
                onApplyFilters(EMPTY_CODE_GROUP_FILTERS);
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
    <section className="pane" aria-label={t.panes.codeGroup}>
      {filter}
      {list}
    </section>
  );
};
