import type { SortDirection, SortState } from '@crefle/web-ui';

export type SortValue = string | number | null | undefined;

const isEmpty = (value: SortValue): value is null | undefined | '' =>
  value === null || value === undefined || value === '';

export const compareSortValues = (
  left: SortValue,
  right: SortValue,
  direction: SortDirection,
): number => {
  const leftEmpty = isEmpty(left);
  const rightEmpty = isEmpty(right);

  if (leftEmpty || rightEmpty) {
    if (leftEmpty && rightEmpty) return 0;

    return leftEmpty ? 1 : -1;
  }

  const sign = direction === 'ascending' ? 1 : -1;

  if (typeof left === 'number' && typeof right === 'number') return (left - right) * sign;

  return String(left).localeCompare(String(right), 'ko', { numeric: true }) * sign;
};

export type SortAccessors<T> = Readonly<Record<string, (row: T) => SortValue>>;

export const sortRows = <T>(
  rows: readonly T[],
  sort: SortState | null,
  accessors: SortAccessors<T>,
): readonly T[] => {
  const accessor = sort === null ? undefined : accessors[sort.key];

  if (sort === null || accessor === undefined) return rows;

  return [...rows].sort((left, right) =>
    compareSortValues(accessor(left), accessor(right), sort.direction),
  );
};
