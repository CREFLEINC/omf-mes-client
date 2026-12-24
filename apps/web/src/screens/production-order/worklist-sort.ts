import type { SortState } from '@crefle/web-ui';

import type { WorklistOrder } from './worklist-queries';

const SORT_STATE_OF: Record<WorklistOrder, SortState | null> = {
  received: null,
  newest: { key: 'plannedStartDate', direction: 'descending' },
  oldest: { key: 'plannedStartDate', direction: 'ascending' },
  itemCodeAsc: { key: 'itemCode', direction: 'ascending' },
  itemCodeDesc: { key: 'itemCode', direction: 'descending' },
};

export const sortStateOf = (order: WorklistOrder): SortState | null => SORT_STATE_OF[order];

export const worklistOrderOf = (sort: SortState | null): WorklistOrder => {
  if (sort === null) return 'received';
  const descending = sort.direction === 'descending';
  if (sort.key === 'itemCode') return descending ? 'itemCodeDesc' : 'itemCodeAsc';
  return descending ? 'newest' : 'oldest';
};

export const sortRowsByItemCode = <Row extends { itemCode: string }>(
  rows: Row[],
  order: WorklistOrder,
): Row[] => {
  if (order !== 'itemCodeAsc' && order !== 'itemCodeDesc') return rows;
  const sign = order === 'itemCodeDesc' ? -1 : 1;
  return [...rows].sort((a, b) => {
    if (a.itemCode === '' || b.itemCode === '') {
      return Number(a.itemCode === '') - Number(b.itemCode === '');
    }
    return sign * a.itemCode.localeCompare(b.itemCode, 'en', { numeric: true });
  });
};
