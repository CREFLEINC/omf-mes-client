import type { components } from '@omf-mes/api-client';

type Location = components['schemas']['Location'];

export const compareLocationCodes = (a: string, b: string): number =>
  a.localeCompare(b, 'en', { numeric: true });

export const locationShownName = (location: Pick<Location, 'locationName' | 'aliasName'>): string =>
  location.aliasName?.trim() || location.locationName;

const parentInList = (item: Location, known: ReadonlySet<number>): number | null => {
  const parentId = item.parentLocationId;
  return parentId === null ||
    parentId === undefined ||
    parentId === item.locationId ||
    !known.has(parentId)
    ? null
    : parentId;
};

export const parentLocationIds = (items: readonly Location[]): Set<number> => {
  const known = new Set(items.map((item) => item.locationId));
  const parents = new Set<number>();
  for (const item of items) {
    const parentId = parentInList(item, known);
    if (parentId !== null) parents.add(parentId);
  }
  return parents;
};

export const initialExpandedLocationIds = (
  items: readonly Location[],
  all = false,
): Set<number> => {
  if (all) return parentLocationIds(items);
  const known = new Set(items.map((item) => item.locationId));
  const rootIds = new Set(
    items.filter((item) => parentInList(item, known) === null).map((item) => item.locationId),
  );
  return new Set([...parentLocationIds(items)].filter((id) => rootIds.has(id)));
};

export interface LocationTreeRow {
  location: Location;
  depth: number;
  hasChildren: boolean;
}

const byLocationCode = (a: Location, b: Location): number =>
  compareLocationCodes(a.locationCode, b.locationCode);

export const buildLocationRows = (
  items: readonly Location[],
  expandedIds: ReadonlySet<number>,
): LocationTreeRow[] => {
  const byId = new Map<number, Location>(items.map((item) => [item.locationId, item]));

  const childrenOf = new Map<number, Location[]>();
  const roots: Location[] = [];

  for (const item of items) {
    const parentId = item.parentLocationId;
    if (
      parentId === null ||
      parentId === undefined ||
      parentId === item.locationId ||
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
    siblings.sort(byLocationCode);
  }

  const reachable = new Set<number>();
  const markReachable = (location: Location): void => {
    if (reachable.has(location.locationId)) return;
    reachable.add(location.locationId);
    for (const child of childrenOf.get(location.locationId) ?? []) {
      markReachable(child);
    }
  };
  for (const root of roots) {
    markReachable(root);
  }

  const orderedRoots = [...roots, ...items.filter((item) => !reachable.has(item.locationId))].sort(
    byLocationCode,
  );

  const rows: LocationTreeRow[] = [];
  const visited = new Set<number>();

  const visit = (location: Location, depth: number): void => {
    if (visited.has(location.locationId)) return;
    visited.add(location.locationId);

    const children = childrenOf.get(location.locationId) ?? [];
    rows.push({ location, depth, hasChildren: children.length > 0 });

    if (!expandedIds.has(location.locationId)) return;
    for (const child of children) {
      visit(child, depth + 1);
    }
  };

  for (const root of orderedRoots) {
    visit(root, 0);
  }

  return rows;
};
