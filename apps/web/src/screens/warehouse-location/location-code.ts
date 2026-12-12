import type { LocationLevelCode } from '../../patterns/location-level';
import { isSystemLocation } from '../../patterns/system-location';
import type { Location } from './types';

const LEVEL_PREFIX: Record<LocationLevelCode, string> = {
  ZONE: 'Z',
  RACK: 'R',
  LEVEL: 'L',
  CELL: 'C',
};

const LEVEL_DIGITS: Record<LocationLevelCode, number> = {
  ZONE: 2,
  RACK: 3,
  LEVEL: 2,
  CELL: 2,
};

export const locationCodeAt = (
  level: LocationLevelCode,
  parentCode: string | null,
  n: number,
): string => {
  const own = `${LEVEL_PREFIX[level]}${String(n).padStart(LEVEL_DIGITS[level], '0')}`;
  return parentCode === null ? own : `${parentCode}-${own}`;
};

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const maxLocationSequence = (
  level: LocationLevelCode,
  parentCode: string | null,
  siblingCodes: readonly string[],
): number => {
  const head = parentCode === null ? '' : `${escapeRegExp(parentCode)}-`;
  const pattern = new RegExp(`^${head}${LEVEL_PREFIX[level]}(\\d+)$`);
  return siblingCodes.reduce((max, code) => {
    const match = pattern.exec(code);
    return match === null ? max : Math.max(max, Number(match[1]));
  }, 0);
};

export function issueLocationCode(
  level: LocationLevelCode,
  parent: Location,
  items: readonly Location[],
): string;
export function issueLocationCode(
  level: LocationLevelCode,
  parent: Location | null,
  items: readonly Location[],
  locationPrefix: string,
): string;
export function issueLocationCode(
  level: LocationLevelCode,
  parent: Location | null,
  items: readonly Location[],
  locationPrefix?: string,
): string {
  const parentId = parent?.locationId ?? null;
  const siblingCodes = items
    .filter(
      (item) =>
        (item.parentLocationId ?? null) === parentId &&
        item.locationId !== parentId &&
        !isSystemLocation(item),
    )
    .map((item) => item.locationCode);
  const parentCode = parent?.locationCode ?? locationPrefix ?? null;
  return locationCodeAt(
    level,
    parentCode,
    maxLocationSequence(level, parentCode, siblingCodes) + 1,
  );
}
