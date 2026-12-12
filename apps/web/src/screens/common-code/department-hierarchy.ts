import type { DepartmentRow, LookupEntry } from './types';

export const ORPHAN_GROUP_KEY = '__orphan__';

export const indexById = (rows: readonly DepartmentRow[]): Map<number, DepartmentRow> =>
  new Map(rows.map((row) => [row.departmentId, row]));

const byCode = (a: DepartmentRow, b: DepartmentRow): number => {
  if (a.departmentCode < b.departmentCode) return -1;
  if (a.departmentCode > b.departmentCode) return 1;
  return 0;
};

export const groupKeyOf = (
  row: DepartmentRow,
  byId: ReadonlyMap<number, DepartmentRow>,
): string => {
  if (row.parentDepartmentId === null) return String(row.departmentId);

  return byId.has(row.parentDepartmentId) ? String(row.parentDepartmentId) : ORPHAN_GROUP_KEY;
};

export const orderForGrouping = (
  rows: readonly DepartmentRow[],
  byId: ReadonlyMap<number, DepartmentRow>,
): DepartmentRow[] => {
  const groups = new Map<string, DepartmentRow[]>();

  for (const row of rows) {
    const key = groupKeyOf(row, byId);
    const members = groups.get(key);

    if (members === undefined) {
      groups.set(key, [row]);
    } else {
      members.push(row);
    }
  }

  const orderedKeys = [...groups.keys()].sort((a, b) => {
    if (a === ORPHAN_GROUP_KEY) return 1;
    if (b === ORPHAN_GROUP_KEY) return -1;

    const left = byId.get(Number(a));
    const right = byId.get(Number(b));
    if (left === undefined || right === undefined) return 0;
    return byCode(left, right);
  });

  return orderedKeys.flatMap((key) => {
    const members = [...(groups.get(key) ?? [])].sort(byCode);
    const headIndex = members.findIndex((row) => String(row.departmentId) === key);
    if (headIndex <= 0) return members;

    const head = members[headIndex];
    return head === undefined
      ? members
      : [head, ...members.filter((_row, index) => index !== headIndex)];
  });
};

export const hasDeepHierarchy = (
  rows: readonly DepartmentRow[],
  byId: ReadonlyMap<number, DepartmentRow>,
): boolean =>
  rows.some((row) => {
    if (row.parentDepartmentId === null) return false;

    const parent = byId.get(row.parentDepartmentId);
    return parent !== undefined && parent.parentDepartmentId !== null;
  });

export const parentOptionsFor = (
  entries: readonly LookupEntry[],
  editingDepartmentId: number | null,
): LookupEntry[] =>
  entries
    .filter((entry) => entry.value !== String(editingDepartmentId))
    .sort((a, b) => {
      if (a.label < b.label) return -1;
      if (a.label > b.label) return 1;
      return 0;
    });
