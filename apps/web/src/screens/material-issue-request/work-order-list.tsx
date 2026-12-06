import { messages } from '@omf-mes/i18n';

import { lookupDisplayLabel } from '../../patterns/lookup-display';
import { ListEmptyRow } from '../../patterns/list-empty';
import { ROW_PICK_CLASS, rowPickHandlers } from '../../patterns/row-pick';
import type { LookupResult } from './lookups';
import type { WorkOrderView } from './types';

const t = messages.materialIssueRequest;

export interface WorkOrderListProps {
  rows: readonly WorkOrderView[];
  selectedId: number | null;
  uomLookup: LookupResult;
  isLocked: boolean;
  onSelect: (workOrderId: string) => void;
}

/**
 * 왼쪽 W/O 목록 — 검색 결과를 표로 보이고, 줄을 누르면 오른쪽에 요청 작성이 열린다(입고 관리 짜임 · 사용자 지시 2026-12-06).
 * 예전엔 W/O 선택 칸이었다. 표 생김새는 출고 요청 현황 목록과 같다.
 */
export const WorkOrderList = ({
  rows,
  selectedId,
  uomLookup,
  isLocked,
  onSelect,
}: WorkOrderListProps) => (
  <div className="material-issue-status-box material-issue-request-wo-list">
    <table
      className="material-issue-status-table"
      aria-label={t.panes.workOrders}
      {...rowPickHandlers}
    >
      <thead>
        <tr>
          <th scope="col">{t.columns.workOrderNo}</th>
          <th scope="col">{t.columns.itemCode}</th>
          <th scope="col">{t.columns.operation}</th>
          <th scope="col">{t.columns.orderQty}</th>
          <th scope="col">{t.columns.type}</th>
        </tr>
      </thead>
      <tbody>
        {rows.length === 0 ? <ListEmptyRow colSpan={5} title={t.empty.noWorkOrderOption} /> : null}
        {rows.map((row) => {
          const selected = row.workOrderId === selectedId;

          return (
            <tr key={row.workOrderId} aria-selected={selected}>
              <td>
                <button
                  type="button"
                  className={`link-cell ${ROW_PICK_CLASS}`}
                  aria-current={selected ? 'true' : undefined}
                  disabled={isLocked}
                  onClick={() => onSelect(String(row.workOrderId))}
                >
                  {row.workOrderNo}
                </button>
              </td>
              <td>{row.itemCode ?? t.values.empty}</td>
              <td>{row.routingOperationName ?? t.values.empty}</td>
              <td data-align="end">
                {`${String(row.orderQty)} ${lookupDisplayLabel(uomLookup, row.uomId)}`}
              </td>
              <td data-align="center">{row.workOrderTypeCode}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  </div>
);
