import { shownNameOf } from './location-search';
import type { Location } from './types';

const LEVEL_ORDER = ['ZONE', 'RACK', 'LEVEL', 'CELL'] as const;

type LevelCode = (typeof LEVEL_ORDER)[number];

export interface LevelRow {
  key: string;
  level: string | null;
  items: Location[];
}

export type RackKind = 'rack' | 'zone' | 'loose';

export interface RackGroup {
  key: string;
  kind: RackKind;
  name: string;
  code: string | null;
  rows: LevelRow[];
}

export interface ZoneGroup {
  key: string;
  name: string | null;
  code: string | null;
  racks: RackGroup[];
}

const nameOf = (location: Location): string => shownNameOf(location) ?? location.locationCode;

const codeBeside = (location: Location): string | null =>
  shownNameOf(location) === null ? null : location.locationCode;

const pathOf = (byId: ReadonlyMap<number, Location>, leaf: Location): Location[] => {
  const path = [leaf];
  let parentId = leaf.parentLocationId ?? null;

  while (parentId !== null && path.length < LEVEL_ORDER.length) {
    const parent = byId.get(parentId);

    if (parent === undefined) break;
    path.unshift(parent);
    parentId = parent.parentLocationId ?? null;
  }

  return path;
};

const levelNameOf = (location: Location): string =>
  /-L0*(\d+)$/u.exec(location.locationCode)?.[1] ?? nameOf(location);

const upsert = <T extends { key: string }>(list: T[], next: T): T => {
  const found = list.find((each) => each.key === next.key);

  if (found !== undefined) return found;
  list.push(next);

  return next;
};

export const buildZones = (all: readonly Location[], leaves: readonly Location[]): ZoneGroup[] => {
  const byId = new Map(all.map((each) => [each.locationId, each]));
  const zones = new Map<string, ZoneGroup>();

  for (const leaf of leaves) {
    const path = pathOf(byId, leaf);
    const at = (code: LevelCode): Location | undefined =>
      path.find((each, index) => (each.locationLevelCode ?? LEVEL_ORDER[index]) === code);
    const zoneAt = at('ZONE');
    const zone = zoneAt === leaf ? undefined : zoneAt;
    const rack = at('RACK');
    const level = at('LEVEL');
    const zoneKey = zone === undefined ? 'none' : String(zone.locationId);
    const group: ZoneGroup = zones.get(zoneKey) ?? {
      key: zoneKey,
      name: zone === undefined ? null : nameOf(zone),
      code: zone === undefined ? null : codeBeside(zone),
      racks: [],
    };
    zones.set(zoneKey, group);

    const isInRack = rack !== undefined && rack !== leaf;
    const target = upsert(
      group.racks,
      isInRack
        ? {
            key: `rack-${String(rack.locationId)}`,
            kind: 'rack',
            name: nameOf(rack),
            code: codeBeside(rack),
            rows: [],
          }
        : {
            key: `zone-${zoneKey}`,
            kind: zone === undefined ? 'loose' : 'zone',
            name: group.name ?? '',
            code: group.code,
            rows: [],
          },
    );
    const hasLevelRow = isInRack && level !== undefined && level !== leaf;

    upsert(target.rows, {
      key: hasLevelRow ? String(level.locationId) : 'flat',
      level: hasLevelRow ? levelNameOf(level) : null,
      items: [],
    }).items.push(leaf);
  }

  for (const zone of zones.values()) {
    for (const rack of zone.racks) {
      rack.rows.sort((left, right) =>
        (right.level ?? '').localeCompare(left.level ?? '', 'ko-KR', { numeric: true }),
      );
    }
  }

  return [...zones.values()];
};

export const racksOf = (zones: readonly ZoneGroup[]): RackGroup[] => {
  const racks: RackGroup[] = [];

  for (const rack of zones.flatMap((zone) => zone.racks)) {
    const last = racks.at(-1);

    if (rack.kind === 'loose' && last?.kind === 'loose') {
      racks[racks.length - 1] = {
        ...last,
        rows: [
          {
            key: 'flat',
            level: null,
            items: [...last.rows, ...rack.rows].flatMap((row) => row.items),
          },
        ],
      };
    } else racks.push(rack);
  }

  return racks;
};

export const idsOf = (racks: readonly RackGroup[]): number[] =>
  racks.flatMap((rack) => rack.rows.flatMap((row) => row.items.map((item) => item.locationId)));

export interface PlacedLocation {
  location: Location;
  zone: ZoneGroup;
  rack: RackGroup;
  level: string | null;
}

export const placesOf = (zones: readonly ZoneGroup[]): PlacedLocation[] =>
  zones.flatMap((zone) =>
    zone.racks.flatMap((rack) =>
      [...rack.rows].reverse().flatMap((row) =>
        row.items.map((location) => ({
          location,
          zone,
          rack,
          level: row.level ?? /-L0*(\d+)$/u.exec(location.locationCode)?.[1] ?? null,
        })),
      ),
    ),
  );
