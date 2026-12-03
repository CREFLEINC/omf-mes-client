import { type Column, EmptyState, Table } from '@crefle/web-ui';

import { useColumnOrder } from '../../patterns/column-grip-order';
import { useFitColumns } from '../../patterns/column-fit';
import { useColumnWidths } from '../../patterns/column-resize';
import type { IssueRow } from './types';

/** 선택칸이 쓰는 폭 — 열 목록 밖이라 맞출 때 뺀다. */
const SELECT_COLUMN_WIDTH = 48;

export interface IssueTableProps {
  /** 열 폭 · 순서를 저장하는 이름 — 표마다 다르게. */
  storageKey: string;
  label: string;
  columns: Column<IssueRow>[];
  rows: readonly IssueRow[];
  selectedId: number | null;
  onSelect: (goodsIssueId: number | null) => void;
  emptyTitle: string;
}

/**
 * 폐기 전표 목록 표 — 「폐기」 탭과 [일괄 폐기] 팝업 처리 이력(omf-all-around#395). 한 줄만 고르고, 같은 줄을 다시 누르면
 * 고름이 풀린다. 열 폭 끌기 · 순서 바꾸기는 다른 표와 같다.
 */
export const IssueTable = ({
  storageKey,
  label,
  columns,
  rows,
  selectedId,
  onSelect,
  emptyTitle,
}: IssueTableProps) => {
  const ordered = useColumnOrder(`${storageKey}:order`, columns);
  const resizable = useColumnWidths(storageKey, ordered, { fitContent: true });
  const fit = useFitColumns(resizable.columns, { scrollX: true, reserve: SELECT_COLUMN_WIDTH });

  return (
    <div ref={fit.ref} className="wide-table" style={resizable.style}>
      <Table
        density="compact"
        aria-label={label}
        columns={fit.columns}
        rows={[...rows]}
        getRowId={(row) => String(row.goodsIssueId)}
        selectable
        selectedIds={selectedId === null ? [] : [String(selectedId)]}
        onSelectionChange={(ids) => {
          const last = ids.at(-1);
          onSelect(last === undefined ? null : Number(last));
        }}
        empty={<EmptyState size="sm" live title={emptyTitle} />}
      />
    </div>
  );
};
