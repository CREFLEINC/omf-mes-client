import { compareLocationCodes, type LocationTreeRow } from '../../patterns/location-tree';
import type { Location } from './types';

export type LocationViewMode = 'tree' | 'leaf';

export const LOCATION_VIEW_PARAM = 'view';

export const readLocationViewMode = (raw: string | null): LocationViewMode =>
  raw === 'leaf' ? 'leaf' : 'tree';

const STORABLE_LEVELS = new Set<Location['locationLevelCode']>(['RACK', 'LEVEL', 'CELL']);

export const buildLeafLocationRows = (items: readonly Location[]): LocationTreeRow[] =>
  items
    .filter((item) => item.isLeaf && STORABLE_LEVELS.has(item.locationLevelCode))
    .sort((a, b) => compareLocationCodes(a.locationCode, b.locationCode))
    .map((location) => ({ location, depth: 0, hasChildren: false }));

export const locationShownLabel = (
  location: Pick<Location, 'locationCode' | 'aliasName'>,
): string => location.aliasName?.trim() || location.locationCode;

export const parentPathOf = (location: Location, byId: ReadonlyMap<number, Location>): string => {
  const path: string[] = [];
  let parentId = location.parentLocationId ?? null;
  const seen = new Set<number>();
  while (parentId !== null && !seen.has(parentId)) {
    seen.add(parentId);
    const parent = byId.get(parentId);
    if (parent === undefined) break;
    path.unshift(locationShownLabel(parent));
    if (parent.locationLevelCode === 'RACK') break;
    parentId = parent.parentLocationId ?? null;
  }
  return path.join(' › ');
};
