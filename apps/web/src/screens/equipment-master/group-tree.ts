import type { EquipmentGroup } from './types';

export interface GroupTreeRow {
  group: EquipmentGroup;
  depth: number;
  hasChildren: boolean;
}

const byGroupCode = (a: EquipmentGroup, b: EquipmentGroup): number => {
  if (a.groupCode < b.groupCode) return -1;
  if (a.groupCode > b.groupCode) return 1;
  return 0;
};

export const buildGroupRows = (
  items: EquipmentGroup[],
  expandedIds: ReadonlySet<number>,
): GroupTreeRow[] => {
  const byId = new Map<number, EquipmentGroup>(items.map((item) => [item.equipmentGroupId, item]));

  const childrenOf = new Map<number, EquipmentGroup[]>();
  const roots: EquipmentGroup[] = [];

  for (const item of items) {
    const parentId = item.parentGroupId;
    if (
      parentId === null ||
      parentId === undefined ||
      parentId === item.equipmentGroupId ||
      !byId.has(parentId)
    ) {
      roots.push(item);
      continue;
    }
    const siblings = childrenOf.get(parentId);
    if (siblings) {
      siblings.push(item);
    } else {
      childrenOf.set(parentId, [item]);
    }
  }

  for (const siblings of childrenOf.values()) {
    siblings.sort(byGroupCode);
  }

  const reachable = new Set<number>();
  const markReachable = (group: EquipmentGroup): void => {
    if (reachable.has(group.equipmentGroupId)) return;
    reachable.add(group.equipmentGroupId);
    for (const child of childrenOf.get(group.equipmentGroupId) ?? []) {
      markReachable(child);
    }
  };
  for (const root of roots) {
    markReachable(root);
  }

  const orderedRoots = [
    ...roots,
    ...items.filter((item) => !reachable.has(item.equipmentGroupId)),
  ].sort(byGroupCode);

  const rows: GroupTreeRow[] = [];
  const visited = new Set<number>();

  const visit = (group: EquipmentGroup, depth: number): void => {
    if (visited.has(group.equipmentGroupId)) return;
    visited.add(group.equipmentGroupId);

    const children = childrenOf.get(group.equipmentGroupId) ?? [];
    rows.push({ group, depth, hasChildren: children.length > 0 });

    if (!expandedIds.has(group.equipmentGroupId)) return;
    for (const child of children) {
      visit(child, depth + 1);
    }
  };

  for (const root of orderedRoots) {
    visit(root, 0);
  }

  return rows;
};

export const selfAndDescendantIds = (
  items: EquipmentGroup[],
  groupId: number,
): ReadonlySet<number> => {
  const childrenOf = new Map<number, number[]>();

  for (const item of items) {
    const parentId = item.parentGroupId;
    if (parentId === null || parentId === undefined || parentId === item.equipmentGroupId) continue;
    const siblings = childrenOf.get(parentId);
    if (siblings) {
      siblings.push(item.equipmentGroupId);
    } else {
      childrenOf.set(parentId, [item.equipmentGroupId]);
    }
  }

  const blocked = new Set<number>();
  const walk = (id: number): void => {
    if (blocked.has(id)) return;
    blocked.add(id);
    for (const childId of childrenOf.get(id) ?? []) {
      walk(childId);
    }
  };
  walk(groupId);

  return blocked;
};
