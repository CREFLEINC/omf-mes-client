import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { locationOptionLabel, type LocationLabelSource } from './location-label';

type Location = components['schemas']['Location'];

export const SYSTEM_LOCATION_ROLE = {
  putawayStaging: 'PUTAWAY_STAGING',
  warehouseWhole: 'WAREHOUSE_WHOLE',
} as const satisfies Record<string, NonNullable<Location['systemRoleCode']>>;

export const isSystemLocation = (location: Pick<Location, 'systemRoleCode'>): boolean =>
  location.systemRoleCode !== null;

export const isPutawayStaging = (location: Pick<Location, 'systemRoleCode'>): boolean =>
  location.systemRoleCode === SYSTEM_LOCATION_ROLE.putawayStaging;

const SYSTEM_ROLE_NAMES = messages.warehouseLocation.values.systemRoles;

export const locationLabelWithRole = (
  location: LocationLabelSource & { systemRoleCode?: string | null },
): string => {
  if (location.systemRoleCode === SYSTEM_LOCATION_ROLE.putawayStaging) {
    return SYSTEM_ROLE_NAMES.PUTAWAY_STAGING;
  }
  if (location.systemRoleCode === SYSTEM_LOCATION_ROLE.warehouseWhole) {
    return SYSTEM_ROLE_NAMES.WAREHOUSE_WHOLE;
  }
  return locationOptionLabel(location);
};

export const destinationLocationLabel = (request: {
  destinationLocationId: number | null;
  destinationLocationName?: string;
  destinationLocationCode?: string;
  destinationLocationAliasName?: string | null;
  destinationLocationSystemRoleCode?: string | null;
}): string =>
  request.destinationLocationCode === undefined
    ? (request.destinationLocationName ?? (request.destinationLocationId === null ? '—' : String(request.destinationLocationId)))
    : locationLabelWithRole({
        locationCode: request.destinationLocationCode,
        locationName: request.destinationLocationName ?? null,
        aliasName: request.destinationLocationAliasName ?? null,
        systemRoleCode: request.destinationLocationSystemRoleCode ?? null,
      });
