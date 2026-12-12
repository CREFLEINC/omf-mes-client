import { compareLocationCodes } from '../../patterns/location-tree';
import { locationCodeAt, maxLocationSequence } from './location-code';
import type { Location } from './types';

export const RACK_LAYOUT_MAX_LEVELS = 99;
export const RACK_LAYOUT_MAX_CELLS = 99;

export interface RackLayoutEntry {
  kind: 'LEVEL' | 'CELL';
  locationCode: string;
  locationName: string;
  parentLocationId: number | null;
  parentCode: string | null;
}

const childrenOf = (items: readonly Location[], parentId: number): Location[] =>
  items
    .filter((item) => item.parentLocationId === parentId && item.locationId !== parentId)
    .sort((a, b) => compareLocationCodes(a.locationCode, b.locationCode));

export const currentRackLayout = (
  rack: Location,
  items: readonly Location[],
): { levelCount: number; cellCount: number } => {
  const levels = childrenOf(items, rack.locationId);
  return {
    levelCount: levels.length,
    cellCount: Math.max(0, ...levels.map((level) => childrenOf(items, level.locationId).length)),
  };
};

export const planRackLayout = (
  rack: Location,
  items: readonly Location[],
  levelCount: number,
  cellCount: number,
): RackLayoutEntry[] => {
  const existingLevels = childrenOf(items, rack.locationId);
  const entries: RackLayoutEntry[] = [];
  let nextLevelNo =
    maxLocationSequence(
      'LEVEL',
      rack.locationCode,
      existingLevels.map((level) => level.locationCode),
    ) + 1;

  for (let index = 0; index < Math.max(levelCount, existingLevels.length); index += 1) {
    const existing = existingLevels[index];
    let levelCode: string;
    let levelId: number | null = null;
    let existingCells: Location[] = [];

    if (existing !== undefined) {
      levelCode = existing.locationCode;
      levelId = existing.locationId;
      existingCells = childrenOf(items, existing.locationId);
    } else {
      levelCode = locationCodeAt('LEVEL', rack.locationCode, nextLevelNo);
      nextLevelNo += 1;
      entries.push({
        kind: 'LEVEL',
        locationCode: levelCode,
        locationName: `${String(index + 1)}층`,
        parentLocationId: rack.locationId,
        parentCode: null,
      });
    }

    let nextCellNo =
      maxLocationSequence(
        'CELL',
        levelCode,
        existingCells.map((cell) => cell.locationCode),
      ) + 1;
    for (let cellNo = existingCells.length + 1; cellNo <= cellCount; cellNo += 1) {
      entries.push({
        kind: 'CELL',
        locationCode: locationCodeAt('CELL', levelCode, nextCellNo),
        locationName: `${String(cellNo)}번`,
        parentLocationId: levelId,
        parentCode: levelId === null ? levelCode : null,
      });
      nextCellNo += 1;
    }
  }

  return entries;
};

export const planRackRemovals = (
  rack: Location,
  items: readonly Location[],
  levelCount: number,
  cellCount: number,
): Location[] => {
  const levels = childrenOf(items, rack.locationId);
  return [
    ...levels.slice(levelCount).reverse(),
    ...levels
      .slice(0, levelCount)
      .flatMap((level) => childrenOf(items, level.locationId).slice(cellCount).reverse()),
  ];
};

export interface RackGridCell {
  locationCode: string;
  isNew: boolean;
  isRemoved: boolean;
}

export interface RackGridRow {
  levelNo: number;
  locationCode: string;
  isNew: boolean;
  isRemoved: boolean;
  cells: RackGridCell[];
}

export const rackLayoutGrid = (
  rack: Location,
  items: readonly Location[],
  plan: readonly RackLayoutEntry[],
  removals: readonly Location[] = [],
): RackGridRow[] => {
  const removed = new Set(removals.map((item) => item.locationId));
  const rows: RackGridRow[] = childrenOf(items, rack.locationId).map((level) => ({
    levelNo: 0,
    locationCode: level.locationCode,
    isNew: false,
    isRemoved: removed.has(level.locationId),
    cells: childrenOf(items, level.locationId).map((cell) => ({
      locationCode: cell.locationCode,
      isNew: false,
      isRemoved: removed.has(level.locationId) || removed.has(cell.locationId),
    })),
  }));
  const byCode = new Map(rows.map((row) => [row.locationCode, row]));
  const byId = new Map(
    childrenOf(items, rack.locationId).map((level) => [level.locationId, level.locationCode]),
  );

  for (const entry of plan) {
    if (entry.kind === 'LEVEL') {
      const row: RackGridRow = {
        levelNo: 0,
        locationCode: entry.locationCode,
        isNew: true,
        isRemoved: false,
        cells: [],
      };
      rows.push(row);
      byCode.set(entry.locationCode, row);
      continue;
    }
    const levelCode =
      entry.parentCode ??
      (entry.parentLocationId === null ? undefined : byId.get(entry.parentLocationId));
    byCode
      .get(levelCode ?? '')
      ?.cells.push({ locationCode: entry.locationCode, isNew: true, isRemoved: false });
  }

  return rows.map((row, index) => ({ ...row, levelNo: index + 1 })).reverse();
};
