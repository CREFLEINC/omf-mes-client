import { Checkbox, type Column, EmptyState, type SortState, Table } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { MouseEvent } from 'react';

import { useColumnOrder } from '../../patterns/column-grip-order';
import { useFitColumns } from '../../patterns/column-fit';
import { useColumnWidths } from '../../patterns/column-resize';
import type { IssueRow } from './types';

/** 줄 안에서 제 일을 받는 것 — 여기를 누른 것은 줄 고르기로 넘기지 않는다. */
const INTERACTIVE =
  'button, a, input, select, textarea, label, [role="checkbox"], [role="combobox"], [role="button"]';

const t = messages.productDisposalRequest;

/**
 * 줄 아무 곳이나 누르면 — 선택칸이 있는 줄은 그 선택칸을 누르고(사용자 지시 · omf-all-around#395), 없는 줄(정보만 보는 전표)은
 * 그 줄 하나를 고른다(파란 줄 · 사용자 지시).
 */
const pickRow = (
  event: MouseEvent<HTMLDivElement>,
  onFocus: (goodsIssueId: number) => void,
): void => {
  const target = event.target;
  if (!(target instanceof Element) || target.closest(INTERACTIVE) !== null) return;
  const row = target.closest('tbody tr');
  const checkbox = row?.querySelector<HTMLInputElement>('input[type="checkbox"]:not(:disabled)');
  if (checkbox !== null && checkbox !== undefined) {
    checkbox.click();
    return;
  }
  const id = row?.querySelector<HTMLElement>('[data-issue-id]')?.dataset.issueId;
  if (id !== undefined) onFocus(Number(id));
};

/** 선택칸이 쓰는 폭 — 열 목록 밖이라 맞출 때 뺀다. */
const SELECT_COLUMN_WIDTH = 48;

export interface IssueTableProps {
  /** 열 폭 · 순서를 저장하는 이름 — 표마다 다르게. */
  storageKey: string;
  label: string;
  columns: Column<IssueRow>[];
  rows: readonly IssueRow[];
  /** 고른 전표들 — 체크한 것들, 또는 정보만 보는 전표 하나(그때는 파란 줄). */
  selectedIds: readonly number[];
  /**
   * 체크할 수 있는 전표 — 기타출고 · 폐기 요청을 할 수 있는 것만(사용자 지시). 나머지는 선택칸 없이 눌러서 정보만 본다.
   */
  isCheckable: (row: IssueRow) => boolean;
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
  isCheckable,
  onSelect,
  emptyTitle,
  sort,
  onSortChange,
}: IssueTableProps) => {
  const ordered = useColumnOrder(`${storageKey}:order`, columns);
  const resizable = useColumnWidths(storageKey, ordered, { fitContent: true });
  const fit = useFitColumns(resizable.columns, { scrollX: true, reserve: SELECT_COLUMN_WIDTH });

  const checkableIds = rows.filter(isCheckable).map((row) => row.goodsIssueId);
  /* 체크한 것만 — 정보만 보는 전표를 골라 둔 채 체크하면 그 고름은 풀린다. */
  const checked = selectedIds.filter((id) => checkableIds.includes(id));
  const allChecked = checkableIds.length > 0 && checked.length === checkableIds.length;
  const toggle = (id: number): void => {
    onSelect(checked.includes(id) ? checked.filter((one) => one !== id) : [...checked, id]);
  };
  const selectColumn: Column<IssueRow> = {
    key: '__select',
    header: (
      <Checkbox
        aria-label={t.tab.checkAll}
        checked={allChecked}
        indeterminate={checked.length > 0 && !allChecked}
        disabled={checkableIds.length === 0}
        onChange={() => onSelect(allChecked ? [] : checkableIds)}
      />
    ),
    width: `${String(SELECT_COLUMN_WIDTH)}px`,
    align: 'center',
    render: (row) =>
      isCheckable(row) ? (
        <Checkbox
          className="disposal-row-check"
          aria-label={t.tab.checkRow(row.goodsIssueNo)}
          checked={checked.includes(row.goodsIssueId)}
          onChange={() => toggle(row.goodsIssueId)}
        />
      ) : (
        /* 선택칸 없는 줄 — 고르면 파란 줄(재고 잔액 목록의 고른 줄과 같은 모양). */
        <span
          className="disposal-row-focus"
          data-issue-id={row.goodsIssueId}
          aria-current={
            selectedIds.length === 1 && selectedIds[0] === row.goodsIssueId ? 'true' : undefined
          }
        />
      ),
  };

  return (
    <div
      ref={fit.ref}
      className="wide-table disposal-issue-table"
      style={resizable.style}
      onClick={(event) => pickRow(event, (id) => onSelect([id]))}
    >
      <Table
        density="compact"
        aria-label={label}
        columns={[selectColumn, ...fit.columns]}
        rows={[...rows]}
        getRowId={(row) => String(row.goodsIssueId)}
        empty={<EmptyState size="sm" live title={emptyTitle} />}
        {...(sort === undefined ? {} : { sort, onSortChange })}
      />
    </div>
  );
};
