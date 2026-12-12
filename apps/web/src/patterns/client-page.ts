import type { SortState } from '@crefle/web-ui';
import { useState } from 'react';

export const TAB_PAGE_SIZES = [10, 20, 50] as const;
export type TabPageSize = (typeof TAB_PAGE_SIZES)[number];

export const useClientPage = <T>(
  rows: readonly T[],
  sortAccessors: Readonly<Record<string, (row: T) => string | number>> = {},
) => {
  const [size, setSize] = useState<TabPageSize>(TAB_PAGE_SIZES[0]);
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<SortState | null>(null);
  const total = rows.length;
  const current = Math.min(page, Math.max(1, Math.ceil(total / size)));

  const accessor = sort === null ? undefined : sortAccessors[sort.key];
  const sorted =
    sort === null || accessor === undefined
      ? rows
      : [...rows].sort((a, b) => {
          const x = accessor(a);
          const y = accessor(b);
          const order = x < y ? -1 : x > y ? 1 : 0;
          return sort.direction === 'ascending' ? order : -order;
        });

  return {
    rows: sorted.slice((current - 1) * size, current * size),
    sort,
    onSortChange: (next: SortState | null) => {
      setSort(next);
      setPage(1);
    },
    nav: {
      meta: { page: current, size, total },
      sizes: TAB_PAGE_SIZES,
      onChangePage: setPage,
      onChangeSize: (next: TabPageSize) => {
        setSize(next);
        setPage(1);
      },
    },
  };
};
