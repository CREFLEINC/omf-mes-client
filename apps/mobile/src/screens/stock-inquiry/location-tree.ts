import type { Location } from '../../patterns/locations';

export const locationIdsUnder = (
  rootId: number,
  locations: readonly Pick<Location, 'locationId' | 'parentLocationId'>[],
): Set<number> => {
  const childrenOf = new Map<number, number[]>();

  for (const { locationId, parentLocationId } of locations) {
    if (parentLocationId === null || parentLocationId === undefined) continue;
    const siblings = childrenOf.get(parentLocationId);

    if (siblings === undefined) childrenOf.set(parentLocationId, [locationId]);
    else siblings.push(locationId);
  }

  const inside = new Set([rootId]);

  for (const id of inside) {
    for (const child of childrenOf.get(id) ?? []) inside.add(child);
  }

  return inside;
};
