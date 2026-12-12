import { messages } from '@omf-mes/i18n';

import { LOCATION_LEVEL_CODES, type LocationLevelCode } from '../../patterns/location-level';
import {
  isPutawayStaging,
  isSystemLocation,
  SYSTEM_LOCATION_ROLE,
} from '../../patterns/system-location';
import type { Location } from './types';

export interface LocationSummary {
  total: number;
  levels: Record<LocationLevelCode, number>;
  inactive: number;
  system: Location[];
}

const systemOrder = (location: Location): number =>
  isPutawayStaging(location)
    ? 0
    : location.systemRoleCode === SYSTEM_LOCATION_ROLE.warehouseWhole
      ? 1
      : 2;

export const summarizeLocations = (items: readonly Location[]): LocationSummary => {
  const levels: Record<LocationLevelCode, number> = { ZONE: 0, RACK: 0, LEVEL: 0, CELL: 0 };
  let inactive = 0;
  const system: Location[] = [];

  for (const item of items) {
    if (!item.isActive) inactive += 1;
    if (isSystemLocation(item)) {
      system.push(item);
      continue;
    }
    const level = item.locationLevelCode;
    if (level !== null && level !== undefined) levels[level] += 1;
  }

  return {
    total: items.length,
    levels,
    inactive,
    system: system.sort((a, b) => systemOrder(a) - systemOrder(b)),
  };
};

export const locationCountText = (summary: LocationSummary): string => {
  const t = messages.warehouseLocation;
  const parts = [t.warehouseInfo.total(summary.total)];
  for (const level of LOCATION_LEVEL_CODES) {
    const count = summary.levels[level];
    if (count > 0) parts.push(t.warehouseInfo.level(t.values.locationLevels[level], count));
  }
  if (summary.inactive > 0) parts.push(t.warehouseInfo.inactive(summary.inactive));

  return parts.join(' · ');
};
