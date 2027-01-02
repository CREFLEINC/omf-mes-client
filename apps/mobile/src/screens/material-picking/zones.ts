import type { PickingZoneSelection } from '@omf-mes/api-client';
import { useEffect, useState } from 'react';

import { readLocal, writeLocal } from '../../patterns/local-store';
import type { ItemRow } from './item-rows';

export const MY_ZONES_KEY = 'material-picking-my-zones';
const MIN_ROWS = 20;
const HELP_ZONES = 5;

export interface Zone {
  name: string;
  left: number;
}

export type PlaceName = (row: ItemRow, locationId: number) => string;

export const zoneNameOf = (placeName: string): string => {
  const parts = placeName.split('-');
  const below = parts.length >= 4 ? 2 : 1;

  return parts.slice(0, Math.max(1, parts.length - below)).join('-');
};

export const zoneNamesOf = (row: ItemRow, placeOf: PlaceName): string[] => [
  ...new Set(
    row.locationIds
      .map((locationId) => zoneNameOf(placeOf(row, locationId)))
      .filter((name) => name !== ''),
  ),
];

export const isInZones = (row: ItemRow, zones: ReadonlySet<string>, placeOf: PlaceName): boolean =>
  zones.size === 0 || zoneNamesOf(row, placeOf).some((name) => zones.has(name));

export const zonesOf = (rows: readonly ItemRow[], placeOf: PlaceName): Zone[] => {
  const left = new Map<string, number>();

  for (const row of rows) {
    for (const name of zoneNamesOf(row, placeOf)) {
      left.set(name, (left.get(name) ?? 0) + (row.state === 'open' ? 1 : 0));
    }
  }

  return [...left]
    .map(([name, count]) => ({ name, left: count }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
};

export const needsZones = (rows: readonly ItemRow[], zones: readonly Zone[]): boolean =>
  rows.length > MIN_ROWS && zones.length > 1;

const isFinished = (zones: readonly Zone[], chosen: readonly string[]): boolean =>
  chosen.length > 0 && !zones.some((zone) => zone.left > 0 && chosen.includes(zone.name));

export const zonesToHelpOf = (
  zones: readonly Zone[],
  selections: readonly PickingZoneSelection[],
  mine: number | null,
): Zone[] => {
  const others = selections.filter((each) => each.terminalId !== mine);
  const pickersIn = ({ name }: Zone) => others.filter((each) => each.zones.includes(name)).length;
  const shareOf = (zone: Zone) => zone.left / (pickersIn(zone) + 1);
  const open = zones
    .filter((zone) => zone.left > 0)
    .sort(
      (a, b) =>
        Number(pickersIn(a) > 0) - Number(pickersIn(b) > 0) ||
        shareOf(b) - shareOf(a) ||
        b.left - a.left,
    );
  const finishedBefore = others.filter(
    (each) => mine !== null && each.terminalId < mine && isFinished(zones, each.zones),
  ).length;
  const first = open[finishedBefore % Math.max(1, open.length)];

  return first === undefined
    ? []
    : [first, ...open.filter((zone) => zone !== first)].slice(0, HELP_ZONES);
};

interface MyZones {
  pickingOrderId: number;
  workerNo: string;
  zones: string[];
}

const NO_ZONES: ReadonlySet<string> = new Set();

const readMyZones = async (): Promise<MyZones | null> => {
  const raw = await readLocal(MY_ZONES_KEY);
  if (raw === null) return null;

  try {
    const saved = JSON.parse(raw) as Partial<MyZones> | null;

    return typeof saved?.pickingOrderId === 'number' &&
      typeof saved.workerNo === 'string' &&
      Array.isArray(saved.zones)
      ? {
          pickingOrderId: saved.pickingOrderId,
          workerNo: saved.workerNo,
          zones: saved.zones.filter((zone) => typeof zone === 'string'),
        }
      : null;
  } catch {
    return null;
  }
};

export const useMyZones = (pickingOrderId: number | null, workerNo: string | null) => {
  const [mine, setMine] = useState<MyZones | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let dropped = false;

    void readMyZones()
      .catch(() => null)
      .then((saved) => {
        if (dropped) return;
        setMine((current) => current ?? saved);
        setReady(true);
      });

    return () => {
      dropped = true;
    };
  }, []);

  const zones =
    mine !== null && mine.pickingOrderId === pickingOrderId && mine.workerNo === workerNo
      ? new Set(mine.zones)
      : NO_ZONES;

  const choose = (next: ReadonlySet<string>) => {
    if (pickingOrderId === null || workerNo === null) return;
    const chosen = { pickingOrderId, workerNo, zones: [...next] };

    setMine(chosen);
    void writeLocal(MY_ZONES_KEY, JSON.stringify(chosen)).catch(() => undefined);
  };

  return [zones, choose, ready] as const;
};
