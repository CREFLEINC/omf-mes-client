import type { HierarchyCode } from './types';

export const ORPHAN_GROUP_KEY = '__orphan__';

export const isCategory = (item: HierarchyCode): boolean => item.parentId === null;

export const indexById = (items: readonly HierarchyCode[]): Map<number, HierarchyCode> =>
  new Map(items.map((item) => [item.id, item]));

const byCode = (a: HierarchyCode, b: HierarchyCode): number => {
  if (a.code < b.code) return -1;
  if (a.code > b.code) return 1;
  return 0;
};

export const groupKeyOf = (
  item: HierarchyCode,
  byId: ReadonlyMap<number, HierarchyCode>,
): string => {
  if (item.parentId === null) return String(item.id);
  return byId.has(item.parentId) ? String(item.parentId) : ORPHAN_GROUP_KEY;
};

export const orderForGrouping = (
  items: readonly HierarchyCode[],
  byId: ReadonlyMap<number, HierarchyCode>,
): HierarchyCode[] => {
  const groups = new Map<string, HierarchyCode[]>();

  for (const item of items) {
    const key = groupKeyOf(item, byId);
    const members = groups.get(key);

    if (members === undefined) {
      groups.set(key, [item]);
    } else {
      members.push(item);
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
    const headIndex = members.findIndex((item) => String(item.id) === key);
    if (headIndex <= 0) return members;

    const head = members[headIndex];
    return head === undefined
      ? members
      : [head, ...members.filter((_item, index) => index !== headIndex)];
  });
};

export const childCountOf = (items: readonly HierarchyCode[], id: number): number =>
  items.filter((item) => item.parentId === id).length;

export const hasChildren = (items: readonly HierarchyCode[], id: number): boolean =>
  items.some((item) => item.parentId === id);

export const categoryOptionsFor = (
  items: readonly HierarchyCode[],
  editingId: number | null,
): HierarchyCode[] =>
  items.filter((item) => isCategory(item) && item.id !== editingId).sort(byCode);
