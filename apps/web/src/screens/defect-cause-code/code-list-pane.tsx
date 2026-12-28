import { Button, type Column, EmptyState, Icon, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useMemo, useState } from 'react';

import { ListTable } from '../../patterns/list-table';
import { PageNav, type PageNavMeta, type PageSize } from '../../patterns/page-nav';
import type { CodeAdapter } from './adapters';
import { FoldAllHeader } from './fold-all-header';
import { DEFAULT_CODE_FILTERS } from './code-options';
import { ORPHAN_GROUP_KEY, groupKeyOf, isCategory } from './hierarchy';
import type { CodeFilters, HierarchyCode } from './types';

const t = messages.defectCauseCode;

export interface CodeListPaneProps {
  adapter: CodeAdapter;
  rows: HierarchyCode[];
  byId: ReadonlyMap<number, HierarchyCode>;
  isLoading: boolean;
  appliedFilters: CodeFilters;
  onApplyFilters: (next: CodeFilters) => void;
  pageMeta: PageNavMeta;
  onChangePage: (page: number) => void;
  onChangePageSize: (size: PageSize) => void;
  loadError: ReactNode;
  referenceCountOf: (id: number) => number | null;
  referenceCappedOf?: (id: number) => boolean;
  linkedProcessCountOf: (id: number) => number | null;
  selectedId: number | null;
  onPick: (id: number) => void;
  onUnpick: () => void;
}

interface TreeRow {
  key: string;
  groupKey: string;
  role: 'head' | 'child';
  code: HierarchyCode | null;
  childCount: number;
}

const buildTree = (
  rows: readonly HierarchyCode[],
  byId: ReadonlyMap<number, HierarchyCode>,
  collapsed: ReadonlySet<string>,
): TreeRow[] => {
  const all = [...byId.values()];
  const out: TreeRow[] = [];
  let current: string | null = null;

  for (const row of rows) {
    const groupKey = groupKeyOf(row, byId);
    if (groupKey !== current) {
      current = groupKey;
      const head = groupKey === ORPHAN_GROUP_KEY ? null : (byId.get(Number(groupKey)) ?? null);
      out.push({
        key: `head:${groupKey}`,
        groupKey,
        role: 'head',
        code: head,
        childCount:
          head === null
            ? rows.filter((item) => groupKeyOf(item, byId) === ORPHAN_GROUP_KEY).length
            : all.filter((item) => item.parentId === head.id && item.id !== head.id).length,
      });
    }
    if (String(row.id) === groupKey) continue;
    if (collapsed.has(groupKey)) continue;
    out.push({
      key: `row:${String(row.id)}`,
      groupKey,
      role: 'child',
      code: row,
      childCount: 0,
    });
  }

  return out;
};

const hasAnyFilter = (filters: CodeFilters): boolean =>
  filters.q !== '' || filters.includeInactive || filters.processId !== '';

const EmptyIcon = ({ name }: { name: string }) => (
  <span className="inspection-standard-empty-icon">
    <Icon name={name} size={20} />
  </span>
);

export const CodeListPane = ({
  adapter,
  rows,
  byId,
  isLoading,
  appliedFilters,
  onApplyFilters,
  pageMeta,
  onChangePage,
  onChangePageSize,
  loadError,
  referenceCountOf,
  referenceCappedOf,
  linkedProcessCountOf,
  selectedId,
  onPick,
  onUnpick,
}: CodeListPaneProps) => {
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());
  const toggle = (key: string): void =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const tree = useMemo(() => buildTree(rows, byId, collapsed), [rows, byId, collapsed]);
  const foldable = tree.filter((row) => row.role === 'head' && row.childCount > 0);
  const anyOpen = foldable.some((row) => !collapsed.has(row.groupKey));
  const currentKey =
    selectedId === null ? null : (tree.find((row) => row.code?.id === selectedId)?.key ?? null);

  const codeCell = (row: TreeRow): ReactNode => {
    const open =
      row.code === null ? (
        <span className="defect-cause-orphan">{t.groupHeaderOrphan}</span>
      ) : (
        <span className="defect-cause-open" title={row.code.code}>
          {row.code.code}
        </span>
      );

    if (row.role === 'child') {
      return <span className="defect-cause-tree-child">{open}</span>;
    }

    const isOpen = !collapsed.has(row.groupKey);
    return (
      <span className="defect-cause-tree-head">
        <button
          type="button"
          className="defect-cause-fold"
          aria-expanded={isOpen}
          aria-label={isOpen ? t.tree.collapse : t.tree.expand}
          disabled={row.childCount === 0}
          onClick={() => toggle(row.groupKey)}
        >
          <Icon name={isOpen ? 'expand_more' : 'chevron_right'} size={18} />
        </button>
        <span className="defect-cause-head-text">{open}</span>
      </span>
    );
  };

  const cell = (render: (code: HierarchyCode) => ReactNode) => (row: TreeRow) =>
    row.code === null ? null : render(row.code);

  const columns: Column<TreeRow>[] = [
    {
      key: 'code',
      align: 'start',
      header: (
        <FoldAllHeader
          anyOpen={anyOpen}
          disabled={foldable.length === 0}
          onCollapseAll={() => setCollapsed(new Set(foldable.map((row) => row.groupKey)))}
          onExpandAll={() => setCollapsed(new Set())}
        >
          {adapter.labels.listCode}
        </FoldAllHeader>
      ),
      width: '180px',
      render: codeCell,
    },
    {
      key: 'name',
      header: adapter.labels.listName,
      width: '180px',
      render: cell((row) => <span title={row.name}>{row.name}</span>),
    },
    {
      key: 'nameVi',
      header: t.fields.nameVi,
      width: '160px',
      render: cell((row) => {
        const nameVi = row.nameVi ?? '';
        return nameVi === '' ? t.values.empty : <span title={nameVi}>{nameVi}</span>;
      }),
    },
    {
      key: 'kind',
      align: 'center',
      header: t.listColumns.kind,
      width: '72px',
      render: cell((row) => (isCategory(row) ? t.detail.kindCategory : t.detail.kindChild)),
    },
    {
      key: 'linkedProcesses',
      align: 'center',
      header: t.listColumns.linkedProcesses,
      width: '88px',
      render: cell((row) => {
        if (isCategory(row)) return null;
        const count = linkedProcessCountOf(row.id);
        return count === null || count === 0 ? t.values.empty : t.values.processCount(count);
      }),
    },
    {
      key: 'isActive',
      header: t.listColumns.isActive,
      width: '80px',
      align: 'center',
      render: cell((row) => (row.isActive ? t.values.yes : t.values.no)),
    },
    {
      key: 'referenceCount',
      align: 'center',
      header: t.fields.referenceCount,
      width: '96px',
      render: cell((row) => {
        const count = referenceCountOf(row.id);
        return count === null
          ? t.values.empty
          : t.values.referenceCount(count, referenceCappedOf?.(row.id) === true);
      }),
    },
  ];

  const emptySlot = hasAnyFilter(appliedFilters) ? (
    <EmptyState
      size="sm"
      live
      icon={<EmptyIcon name="search_off" />}
      title={t.empty.codeNoMatchTitle}
      description={t.empty.codeNoMatchDescription}
      action={
        <Button variant="outlined" onClick={() => onApplyFilters(DEFAULT_CODE_FILTERS)}>
          {messages.common.reset}
        </Button>
      }
    />
  ) : (
    <EmptyState
      size="sm"
      live
      icon={<EmptyIcon name="list_alt" />}
      title={t.empty.codeNoneTitle}
      description={t.empty.codeNoneDescription}
    />
  );

  if (loadError !== null && loadError !== undefined) return <>{loadError}</>;

  if (isLoading) {
    return (
      <div role="status" aria-label={t.loading.codes}>
        <SkeletonText lines={3} />
      </div>
    );
  }

  if (tree.length === 0) return <div className="defect-cause-list-empty">{emptySlot}</div>;

  return (
    <>
      <ListTable
        label={t.panes.list(adapter.labels.tab)}
        storageKey={`omf-mes:defect-cause-code:columns:${adapter.kind}:v5`}
        className="defect-cause-rows"
        scrollX={false}
        columns={columns}
        rows={tree}
        getRowId={(row) => row.key}
        pick={{
          columnKey: 'name',
          label: (row) => row.code?.code ?? '',
          currentId: currentKey,
          canPick: (row) => row.code !== null,
          onPick: (row) => {
            if (row.code !== null) onPick(row.code.id);
          },
          onUnpick,
        }}
        empty={emptySlot}
      />
      <PageNav
        meta={pageMeta}
        buttonSize="md"
        onChangePage={onChangePage}
        onChangeSize={onChangePageSize}
      />
    </>
  );
};
