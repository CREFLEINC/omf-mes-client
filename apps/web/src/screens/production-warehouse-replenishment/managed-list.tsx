import { Chip } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { ListEmptyRow } from '../../patterns/list-empty';
import { ROW_PICK_CLASS, rowPickHandlers } from '../../patterns/row-pick';
import type { ReplenishmentItem } from './api-types';
import { formatQty } from './types';

const t = messages.productionWarehouseReplenishment;
const ti = t.items;
const tr = t.request;

export interface ManagedListProps {
  rows: readonly ReplenishmentItem[];
  isPending: boolean;
  /** 요청 줄에 들어 있는 품목 번호 — 그 줄은 고른 줄로 보인다. */
  picked: readonly string[];
  onToggle: (row: ReplenishmentItem) => void;
}

/**
 * 창고 보충 요청의 왼쪽 목록 — 고른 생산 창고의 관리 품목(입고 관리 짜임 · 사용자 지시 2026-12-06). 품목코드를 누르면 오른쪽
 * 요청 줄로 더하고, 다시 누르면 뺀다. 표 생김새는 다른 보기 표와 같다.
 */
export const ManagedList = ({ rows, isPending, picked, onToggle }: ManagedListProps) => (
  <div className="replenishment-table-scroll replenishment-box">
    <table className="replenishment-table" aria-label={ti.listLabel} {...rowPickHandlers}>
      <thead>
        <tr>
          <th scope="col">{ti.columns.itemCode}</th>
          <th scope="col">{ti.columns.itemName}</th>
          {/* 요청 화면 용어(#472) — 관리 품목 보기의 머리(가용 · 출고 예정 · 쓸 수 있는 양)와 따로 둔다. */}
          <th scope="col" className="is-number">
            {tr.managedColumns.usable}
          </th>
          <th scope="col" className="is-number">
            {tr.managedColumns.point}
          </th>
          <th scope="col" className="is-number">
            {tr.managedColumns.target}
          </th>
          <th scope="col">{ti.columns.uom}</th>
          <th scope="col">{ti.columns.status}</th>
        </tr>
      </thead>
      <tbody>
        {!isPending && rows.length === 0 ? (
          <ListEmptyRow colSpan={7} title={tr.noManaged} description={tr.noManagedHint} />
        ) : null}
        {rows.map((row) => {
          const selected = picked.includes(String(row.itemId));

          return (
            <tr key={row.replenishmentItemId} aria-selected={selected}>
              <td>
                <button
                  type="button"
                  className={`link-cell ${ROW_PICK_CLASS}`}
                  aria-current={selected ? 'true' : undefined}
                  aria-label={selected ? tr.unpickLabel(row.itemCode) : tr.pickLabel(row.itemCode)}
                  onClick={() => onToggle(row)}
                >
                  {row.itemCode}
                </button>
              </td>
              <td>{row.itemName}</td>
              <td data-align="end" className="is-number">
                {formatQty(row.usableQty)}
              </td>
              <td data-align="end" className="is-number">
                {formatQty(row.reorderPointQty)}
              </td>
              <td data-align="end" className="is-number">
                {formatQty(row.targetQty)}
              </td>
              <td>{row.uomCode}</td>
              <td data-align="center">
                <Chip size="sm" status={row.belowPoint ? 'error' : 'success'}>
                  {row.belowPoint ? ti.below : ti.above}
                </Chip>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  </div>
);
