import {
  Button,
  Checkbox,
  type Column,
  EmptyState,
  IconButton,
  SearchInput,
  SkeletonText,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useEffect, useState } from 'react';

import { type MasterDataPlant, plantSelectOf } from '../../patterns/master-data-plant';
import { hasChangedFilters } from '../../patterns/filter-more';
import type { LookupSource } from '../../patterns/lookup-display';
import { UsageChip } from '../../patterns/usage-chip';
import { CutHint } from '../../patterns/cut-hint';
import { ListTable } from '../../patterns/list-table';
import { PAGE_SIZES, PageNav, type PageNavMeta } from '../../patterns/page-nav';
import { type CodeOption, defaultGroupFilters, groupTypeLabel, lookupLabel } from './code-options';
import type { GroupTreeRow } from './group-tree';
import { SelectField } from './select-field';
import type { GroupFilters, LookupEntry } from './types';

export interface GroupListPaneProps {
  rows: GroupTreeRow[];
  isLoading: boolean;
  appliedFilters: GroupFilters;
  onApplyFilters: (next: GroupFilters) => void;
  plantOptions: CodeOption[];
  plant?: MasterDataPlant;
  plants: LookupSource<LookupEntry>;
  expandedIds: ReadonlySet<number>;
  onToggleExpand: (equipmentGroupId: number) => void;
  selectedGroupId: number | null;
  onSelect: (equipmentGroupId: number) => void;
  onUnselect: () => void;
  onAddGroup: () => void;
  pageMeta: PageNavMeta | null;
  onChangePage: (page: number) => void;
  onChangePageSize: (size: number) => void;
  loadError: ReactNode;
}

const t = messages.equipmentMaster;

const INDENT_PX = 20;

const hasAnyFilter = (filters: GroupFilters): boolean =>
  filters.q !== '' || filters.plantId !== '' || filters.includeInactive;

interface GroupDraftFilters {
  q: string;
  plantId: string;
}

const groupDraftOf = (filters: GroupFilters): GroupDraftFilters => ({
  q: filters.q,
  plantId: filters.plantId,
});

export const useGroupListPane = ({
  rows,
  isLoading,
  appliedFilters,
  onApplyFilters,
  plantOptions,
  plant,
  plants,
  expandedIds,
  onToggleExpand,
  selectedGroupId,
  onSelect,
  onUnselect,
  onAddGroup,
  pageMeta,
  onChangePage,
  onChangePageSize,
  loadError,
}: GroupListPaneProps): { filter: ReactNode; list: ReactNode } => {
  const [draft, setDraft] = useState<GroupDraftFilters>(groupDraftOf(appliedFilters));
  const { q: appliedQ, plantId: appliedPlantId } = appliedFilters;

  useEffect(() => {
    setDraft({ q: appliedQ, plantId: appliedPlantId });
  }, [appliedQ, appliedPlantId]);

  const applyDraft = (overrides: Partial<GroupDraftFilters> = {}): void => {
    onApplyFilters({ ...appliedFilters, ...draft, ...overrides });
  };

  const resetAll = (): void => {
    setDraft(groupDraftOf(defaultGroupFilters));
    onApplyFilters(defaultGroupFilters);
  };

  const hasTree = rows.some((row) => row.hasChildren);
  const columns: Column<GroupTreeRow>[] = [
    {
      key: 'groupCode',
      header: t.fields.groupCode,
      width: '200px',
      render: (row) => {
        const isExpanded = expandedIds.has(row.group.equipmentGroupId);

        return (
          <div
            className="tree-toggle"
            data-depth={row.depth}
            style={{ paddingLeft: `${row.depth * INDENT_PX}px` }}
          >
            {row.hasChildren ? (
              <IconButton
                size="sm"
                icon={isExpanded ? 'expand_more' : 'chevron_right'}
                aria-label={isExpanded ? t.groupTable.collapse : t.groupTable.expand}
                onClick={() => onToggleExpand(row.group.equipmentGroupId)}
              />
            ) : hasTree ? (
              <span aria-hidden="true" style={{ display: 'inline-block', width: '32px' }} />
            ) : null}
            <CutHint className="cut-hint-text" text={row.group.groupCode}>
              <span className="bom-tree-code">{row.group.groupCode}</span>
            </CutHint>
          </div>
        );
      },
    },
    {
      key: 'groupName',
      header: t.fields.groupName,
      render: (row) => (
        <CutHint className="cut-hint-text" text={row.group.groupName}>
          {row.group.groupName}
        </CutHint>
      ),
    },
    {
      key: 'groupTypeCode',
      header: t.fields.groupType,
      align: 'center',
      width: '120px',
      render: (row) => groupTypeLabel(row.group.groupTypeCode),
    },
    {
      key: 'plantId',
      header: t.fields.plant,
      width: '128px',
      align: 'center',
      render: (row) => {
        const plantName = lookupLabel(plants, String(row.group.plantId));
        return (
          <CutHint className="cut-hint-text" text={plantName}>
            {plantName}
          </CutHint>
        );
      },
    },
    {
      key: 'itemCount',
      header: t.fields.itemCount,
      align: 'center',
      width: '80px',
      render: (row) => String(row.group.itemCount),
    },
    {
      key: 'isActive',
      header: t.fields.isActive,
      width: '72px',
      align: 'center',
      render: (row) => <UsageChip isActive={row.group.isActive} />,
    },
  ];

  const emptySlot = hasAnyFilter(appliedFilters) ? (
    <EmptyState
      size="sm"
      live
      title={t.empty.groupNoMatchTitle}
      description={t.empty.groupNoMatchDescription}
      action={
        <Button variant="outlined" onClick={resetAll}>
          {messages.common.reset}
        </Button>
      }
    />
  ) : (
    <EmptyState
      size="sm"
      live
      title={t.empty.groupNoneTitle}
      description={t.empty.groupNoneDescription}
      action={<Button onClick={onAddGroup}>{t.actions.addGroup}</Button>}
    />
  );

  const listSlot = (): ReactNode => {
    if (loadError !== null && loadError !== undefined) return loadError;

    if (isLoading) {
      return (
        <div role="status" aria-label={t.loading.groups}>
          <SkeletonText lines={3} />
        </div>
      );
    }

    return (
      <>
        <ListTable
          label={t.panes.groupList}
          storageKey="omf-mes:equipment-master:columns:lines"
          className="equipment-master-line-list"
          minWidth="30rem"
          columns={columns}
          rows={rows}
          getRowId={(row) => String(row.group.equipmentGroupId)}
          pick={{
            columnKey: 'groupName',
            label: (row) => row.group.groupCode,
            currentId: selectedGroupId === null ? null : String(selectedGroupId),
            onPick: (row) => onSelect(row.group.equipmentGroupId),
            onUnpick: onUnselect,
          }}
          empty={emptySlot}
        />
        {pageMeta !== null && (
          <PageNav
            meta={pageMeta}
            onChangePage={onChangePage}
            sizes={PAGE_SIZES}
            onChangeSize={onChangePageSize}
          />
        )}
      </>
    );
  };

  const plantSelect = plantSelectOf(plant, draft.plantId, [
    { value: '', label: t.filters.plantAll },
    ...plantOptions,
  ]);

  const filter = (
    <div className="filter-bar">
      <SearchInput
        label={t.filters.searchLabel}
        placeholder={t.filters.searchPlaceholder}
        value={draft.q}
        onChange={(event) => setDraft((prev) => ({ ...prev, q: event.target.value }))}
        onSearch={(value) => applyDraft({ q: value })}
        clearLabel={messages.common.clear}
      />
      {plantSelect !== null && (
        <SelectField
          label={t.fields.plant}
          options={plantSelect.options}
          value={plantSelect.value}
          onChange={(value) => setDraft((prev) => ({ ...prev, plantId: value }))}
        />
      )}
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
      <div className="field-cell field-cell-unlabeled filter-actions-end">
        <div className="filter-actions">
          <Button onClick={() => applyDraft()}>{messages.common.search}</Button>
          {hasChangedFilters(
            defaultGroupFilters,
            { ...appliedFilters, ...draft },
            appliedFilters,
          ) && (
            <Button variant="outlined" onClick={resetAll}>
              {messages.common.reset}
            </Button>
          )}
        </div>
      </div>
    </div>
  );

  return { filter, list: listSlot() };
};

export const GroupListPane = (props: GroupListPaneProps) => {
  const { filter, list } = useGroupListPane(props);

  return (
    <section className="pane equipment-master-pane" aria-label={t.panes.groupList}>
      <h2 className="pane-title">{t.panes.groupList}</h2>
      {filter}
      {list}
    </section>
  );
};
