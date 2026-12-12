import type { components } from '@omf-mes/api-client';

import { isPutawayStaging } from './system-location';

type Location = components['schemas']['Location'];

export type LocationLevelCode = NonNullable<Location['locationLevelCode']>;

export const LOCATION_LEVEL_CODES = [
  'ZONE',
  'RACK',
  'LEVEL',
  'CELL',
] as const satisfies readonly LocationLevelCode[];

export const isStockableLocation = (
  location: Pick<Location, 'isActive' | 'isLeaf' | 'systemRoleCode'>,
): boolean => location.isActive && !isPutawayStaging(location) && location.isLeaf;
