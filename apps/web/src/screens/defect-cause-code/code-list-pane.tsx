import { Button, Chip, type Column, EmptyState, Icon, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useMemo, useState } from 'react';

import { BoardTable, BoardTablePickButton } from '../../patterns/board-table';
import { PageNav, type PageNavMeta, type PageSize } from '../../patterns/page-nav';
import type { CodeAdapter } from './adapters';
import { FoldAllHeader } from './fold-all-header';
import { DEFAULT_CODE_FILTERS } from './code-options';
import { ORPHAN_GROUP_KEY, groupKeyOf, isCategory } from './hierarchy';
import type { CodeFilters, HierarchyCode } from './types';

const t = messages.defectCauseCode;

export interface CodeListPaneProps {
  /** 탭이 무엇인지는 어댑터만 안다 — 이 부품은 라벨과 화면 표현만 다룬다. */
  adapter: CodeAdapter;
  /** 표시 순서로 이미 정렬된 행. 디자인 시스템 `Table`의 그룹 순서가 이 배열 순서로 정해진다. */
  rows: HierarchyCode[];
  /** 그룹 판정에 쓰는 색인. 상위가 여기 없으면 그 행은 고아 그룹으로 간다. */
  byId: ReadonlyMap<number, HierarchyCode>;
  isLoading: boolean;
  /** 적용된 조건 — 0건 안내를 가른다(조건 줄은 `CodeFilterBar` 가 목록 위에 따로 세운다) */
  appliedFilters: CodeFilters;
  /** 0건 안내의 초기화가 호출한다 */
  onApplyFilters: (next: CodeFilters) => void;
  /** 서버가 준 쪽 정보 — 공용 쪽 이동(총 건수 · 쪽 크기 · 처음/이전/다음/마지막)이 읽는다(#209). */
  pageMeta: PageNavMeta;
  onChangePage: (page: number) => void;
  onChangePageSize: (size: PageSize) => void;
  /**
   * 조회 실패 표시. null이 아니면 표·빈 상태 대신 이것을 낸다 —
   * 실패를 「등록된 코드가 없습니다」로 보이면 사실과 다른 안내가 된다.
   */
  loadError: ReactNode;
  /** 코드별 「사용된 기록」 건수 — 못 받았거나 서버가 셀 수 없으면 null(「—」). */
  referenceCountOf: (id: number) => number | null;
  /** 상세 코드에 연결된 공정 수 — 못 받았으면 null(「—」). 대분류 줄은 칸을 비운다. */
  linkedProcessCountOf: (id: number) => number | null;
  /** 지금 고른 코드(주소 `open`). 줄을 누르면 오른쪽 상세에 그 코드가 선다(입고 관리 짜임 · 2026-12-09). */
  selectedId: number | null;
  onPick: (id: number) => void;
  /** 고른 줄을 한 번 더 누르면 고르기를 푼다. */
  onUnpick: () => void;
}

/** 표의 한 줄 — 대분류(머리)이거나 그 아래 상세(가지). 머리의 `code` 가 없으면 대분류를 못 찾은 묶음이다. */
interface TreeRow {
  key: string;
  groupKey: string;
  role: 'head' | 'child';
  code: HierarchyCode | null;
  /** 머리 — 이 대분류에 딸린 상세 수(전체 목록 기준) */
  childCount: number;
  /** 가지 — 묶음의 마지막 줄이면 세로선을 여기서 끝낸다 */
  isLast: boolean;
}

/**
 * 묶음 순서로 정렬된 행(`orderForGrouping`)을 머리 · 가지 줄로 편다.
 * 대분류가 이 쪽에 없으면 색인에서 찾아 머리로 세운다 — 찾지 못하면 이름 없는 머리 아래 모은다.
 */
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
        isLast: false,
      });
    }
    if (String(row.id) === groupKey) continue; // 대분류 자신은 머리 줄이 이미 그렸다.
    if (collapsed.has(groupKey)) continue;
    out.push({
      key: `row:${String(row.id)}`,
      groupKey,
      role: 'child',
      code: row,
      childCount: 0,
      isLast: false,
    });
  }

  for (let index = 0; index < out.length; index += 1) {
    const row = out[index];
    const next = out[index + 1];
    if (row !== undefined && row.role === 'child')
      row.isLast = next === undefined || next.role === 'head';
  }

  return out;
};

/* 처분 유형 · 공정 조건도 센다(#209 버그 수정) — 빠지면 조건에 걸러 빈 목록을 「아직 등록된 코드가 없습니다」로 안내했다. */
const hasAnyFilter = (filters: CodeFilters): boolean =>
  filters.q !== '' ||
  filters.includeInactive ||
  filters.dispositionTypeCode !== '' ||
  filters.processId !== '';

/** 둥근 바탕 아이콘 — 검사 기준 탭의 빈 안내와 같은 모양(#196). */
const EmptyIcon = ({ name }: { name: string }) => (
  <span className="inspection-standard-empty-icon">
    <Icon name={name} size={20} />
  </span>
);

/** 목록 — 코드를 대분류별로 묶어 보인다. 줄을 누르면 오른쪽 상세에 그 코드가 선다(입고 관리 짜임 · 2026-12-09). */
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
  linkedProcessCountOf,
  selectedId,
  onPick,
  onUnpick,
}: CodeListPaneProps) => {
  /* 접어 둔 대분류(그룹 키). 이 화면에 머무는 동안만 기억한다. */
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());
  const toggle = (key: string): void =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  /*
   * 대분류 줄이 곧 그룹 머리다 — 따로 머리글 줄을 두지 않고, 상세는 선으로 이어 그 아래에 둔다(사용자 지시 · #209).
   * 대분류가 다른 쪽에 있으면 그 대분류를 머리로 세워 관계가 끊겨 보이지 않게 한다.
   */
  const tree = useMemo(() => buildTree(rows, byId, collapsed), [rows, byId, collapsed]);
  /* 고른 코드의 줄 — 이미 3계층인 기존 데이터는 한 코드가 두 줄에 설 수 있어 첫 줄만 칠한다. */
  /* 접고 펼 대분류 — 하위가 있는 머리 줄. 머리의 전체 접기 · 펼치기가 이것만 다룬다(2026-12-09). */
  const foldable = tree.filter((row) => row.role === 'head' && row.childCount > 0);
  const anyOpen = foldable.some((row) => !collapsed.has(row.groupKey));
  const currentKey =
    selectedId === null ? null : (tree.find((row) => row.code?.id === selectedId)?.key ?? null);

  const codeCell = (row: TreeRow): ReactNode => {
    const open =
      row.code === null ? (
        <span className="defect-cause-orphan">{t.groupHeaderOrphan}</span>
      ) : (
        /* 줄 고르기 단추 — 칸 안에 접기 단추가 있어 칸을 통째로 감싸지 않고 코드 글자만 감싼다. */
        <BoardTablePickButton id={row.key} label={row.code.code} current={currentKey === row.key}>
          <span className="defect-cause-open" title={row.code.code}>
            {row.code.code}
          </span>
        </BoardTablePickButton>
      );

    if (row.role === 'child') {
      return (
        <span className="defect-cause-tree-child" data-last={row.isLast ? 'true' : undefined}>
          {open}
        </span>
      );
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
        <span className="defect-cause-head-text">
          {open}
          <span className="defect-cause-child-count">{t.tree.childCount(row.childCount)}</span>
        </span>
      </span>
    );
  };

  /** 대분류를 못 찾은 머리 줄(`code` 없음)은 다른 칸을 비운다. */
  const cell = (render: (code: HierarchyCode) => ReactNode) => (row: TreeRow) =>
    row.code === null ? null : render(row.code);

  /*
   * 한국어명 · 베트남어명은 오른쪽 상세로 옮기고, 줄 끝 단추(수정 · 사용 중지 · 하위 코드 추가)는 상세 위로 옮겼다(2026-12-09).
   * 「공정」 칸(코드 자신의 공정 — 늘 비어 있었다)은 연결된 공정 수로 바꿨다.
   */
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
      key: 'kind',
      align: 'center',
      header: t.listColumns.kind,
      width: '72px',
      render: cell((row) => (isCategory(row) ? t.detail.kindCategory : t.detail.kindChild)),
    },
    ...(adapter.hasDisposition
      ? [
          {
            key: 'dispositionTypeCode',
            align: 'center' as const,
            header: t.fields.disposition,
            width: '96px',
            render: cell((row) =>
              row.dispositionTypeCode === null || row.dispositionTypeCode === undefined
                ? t.values.empty
                : t.values.disposition[row.dispositionTypeCode],
            ),
          },
        ]
      : []),
    {
      key: 'linkedProcesses',
      align: 'end',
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
      align: 'center',
      header: t.listColumns.isActive,
      width: '80px',
      render: cell((row) => (
        <Chip variant="status" size="sm" status={row.isActive ? 'success' : 'idle'}>
          {row.isActive ? t.detail.chipActive : t.detail.chipInactive}
        </Chip>
      )),
    },
    {
      key: 'referenceCount',
      align: 'end',
      header: t.fields.referenceCount,
      width: '96px',
      render: cell((row) => {
        const count = referenceCountOf(row.id);
        return count === null ? t.values.empty : t.values.referenceCount(count);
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

  /** 조회 실패 → 로딩 → 표 순서로 하나만 낸다. 실패했는데 빈 표를 함께 보이면 안 된다. */
  if (loadError !== null && loadError !== undefined) return <>{loadError}</>;

  if (isLoading) {
    return (
      <div role="status" aria-label={t.loading.codes}>
        <SkeletonText lines={3} />
      </div>
    );
  }

  /* 빈 목록 안내는 표 밖에 낸다(#209 버그 수정) — 표 안에 두면 넓은 표 가운데에 서서 좁은 화면에서 잘렸다. */
  if (tree.length === 0) return <div className="defect-cause-list-empty">{emptySlot}</div>;

  return (
    <>
      <BoardTable
        label={t.panes.list(adapter.labels.tab)}
        className="defect-cause-rows"
        columns={columns}
        rows={tree}
        getRowId={(row) => row.key}
        /* `:v3` — 한국어명 · 베트남어명 · 관리 칸을 걷은 뒤라 그 전에 남은 폭을 버린다. */
        widthKey={`omf-mes:defect-cause-code:columns:${adapter.kind}:v3`}
        fit
        pick={{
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
