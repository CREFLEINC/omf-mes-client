import { type Column, EmptyState, type SortState, Table } from '@crefle/web-ui';
import type { MouseEvent } from 'react';

import { useColumnOrder } from '../../patterns/column-grip-order';
import { useFitColumns } from '../../patterns/column-fit';
import { useColumnWidths } from '../../patterns/column-resize';
import type { IssueRow } from './types';

/** 줄 안에서 제 일을 받는 것 — 여기를 누른 것은 줄 고르기로 넘기지 않는다. */
const INTERACTIVE =
  'button, a, input, select, textarea, label, [role="checkbox"], [role="combobox"], [role="button"]';

/**
 * 줄 아무 곳이나 누르면 그 줄의 선택칸을 누른다(사용자 지시 · omf-all-around#395) — 고르기 · 풀기는 선택칸의 것 그대로다.
 */
const toggleRowCheckbox = (event: MouseEvent<HTMLDivElement>): void => {
  const target = event.target;
  if (!(target instanceof Element) || target.closest(INTERACTIVE) !== null) return;
  target
    .closest('tbody tr')
    ?.querySelector<HTMLInputElement>('input[type="checkbox"]:not(:disabled)')
    ?.click();
};

/** 선택칸이 쓰는 폭 — 열 목록 밖이라 맞출 때 뺀다. */
const SELECT_COLUMN_WIDTH = 48;

export interface IssueTableProps {
  /** 열 폭 · 순서를 저장하는 이름 — 표마다 다르게. */
  storageKey: string;
  label: string;
  columns: Column<IssueRow>[];
  rows: readonly IssueRow[];
  /** 고른 전표들 — 여럿을 고를 수 있다(머리줄 선택칸은 이 쪽 전체). */
  selectedIds: readonly number[];
  onSelect: (goodsIssueIds: number[]) => void;
  emptyTitle: string;
  /** 서버 정렬 — 주면 표가 행을 다시 늘어놓지 않고 받은 순서대로 그린다(처리 이력의 출고일시 · omf-all-around#395). */
  sort?: SortState;
  onSortChange?: (next: SortState | null) => void;
}

/**
 * 폐기 전표 목록 표 — 「폐기」 탭과 [일괄 폐기] 팝업 처리 이력(omf-all-around#395). 여러 줄을 고를 수 있고(머리줄은 쪽 전체),
 * 한 줄이면 그 전표의 결재 진행, 여럿이면 한꺼번에 기타출고한다. 열 폭 끌기 · 순서 바꾸기는 다른 표와 같다.
 */
export const IssueTable = ({
  storageKey,
  label,
  columns,
  rows,
  selectedIds,
  onSelect,
  emptyTitle,
  sort,
  onSortChange,
}: IssueTableProps) => {
  const ordered = useColumnOrder(`${storageKey}:order`, columns);
  const resizable = useColumnWidths(storageKey, ordered, { fitContent: true });
  const fit = useFitColumns(resizable.columns, { scrollX: true, reserve: SELECT_COLUMN_WIDTH });

  return (
    <div
      ref={fit.ref}
      className="wide-table disposal-issue-table"
      style={resizable.style}
      onClick={toggleRowCheckbox}
    >
      <Table
        density="compact"
        aria-label={label}
        columns={fit.columns}
        rows={[...rows]}
        getRowId={(row) => String(row.goodsIssueId)}
        selectable
        selectedIds={selectedIds.map(String)}
        onSelectionChange={(ids) => {
          onSelect(ids.map(Number));
        }}
        empty={<EmptyState size="sm" live title={emptyTitle} />}
        {...(sort === undefined ? {} : { sort, onSortChange })}
      />
    </div>
  );
};
