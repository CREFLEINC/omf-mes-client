import { useState } from 'react';

import { hasMarker, type LayoutDraft } from './layout-draft';
import type { LocationView } from './types';

type PlaceableLocation = Pick<LocationView, 'locationId' | 'locationLevelCode'>;
type TreeLocation = Pick<LocationView, 'locationId' | 'parentLocationId'>;

const PLACEABLE_LEVELS: ReadonlySet<string> = new Set(['ZONE', 'RACK']);

export const isPlaceable = (location: Pick<LocationView, 'locationLevelCode'>): boolean =>
  location.locationLevelCode !== null && PLACEABLE_LEVELS.has(location.locationLevelCode);

export const splitPlaceable = (
  markers: LayoutDraft,
  locations: readonly PlaceableLocation[],
): { kept: LayoutDraft; dropped: number } => {
  const levelOf = new Map(locations.map((item) => [item.locationId, item.locationLevelCode]));
  const kept = markers.filter((marker) => {
    const level = levelOf.get(marker.locationId);

    return level === undefined || level === null || PLACEABLE_LEVELS.has(level);
  });

  return kept.length === markers.length
    ? { kept: markers, dropped: 0 }
    : { kept, dropped: markers.length - kept.length };
};

export const highlightTarget = (
  selectedId: number | null,
  markers: LayoutDraft,
  locations: readonly TreeLocation[],
): number | null => {
  const parentOf = new Map(locations.map((item) => [item.locationId, item.parentLocationId]));
  const visited = new Set<number>();
  let current: number | null | undefined = selectedId;

  while (current !== null && current !== undefined && !visited.has(current)) {
    if (hasMarker(markers, current)) return current;
    visited.add(current);
    current = parentOf.get(current);
  }

  return null;
};

export const useKnownLocations = <T extends PlaceableLocation>(
  scope: number | null,
  rows: readonly T[],
): readonly T[] => {
  const [known, setKnown] = useState<{ scope: number | null; list: readonly T[] }>({
    scope,
    list: rows,
  });

  if (known.scope !== scope) {
    const next = { scope, list: rows };

    setKnown(next);
    return next.list;
  }

  const seen = new Set(known.list.map((item) => item.locationId));
  const added = rows.filter((item) => !seen.has(item.locationId));

  if (added.length > 0) {
    const next = { scope, list: [...known.list, ...added] };

    setKnown(next);
    return next.list;
  }

  return known.list;
};
