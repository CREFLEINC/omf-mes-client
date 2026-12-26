import type { InventoryTransactionLineEnd } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { locationOptionLabel, type LocationLabelSource } from '../../patterns/location-label';
import { SYSTEM_LOCATION_ROLE } from '../../patterns/system-location';
import { warehouseLocalName } from '../../patterns/warehouse-name';

const WHOLE_LOCATION_SUFFIX = 'SYS-WHOLE';

export const WHOLE_LOCATION_LABEL =
  messages.warehouseLocation.values.systemRoles[SYSTEM_LOCATION_ROLE.warehouseWhole];

export const isWholeLocation = (locationCode: string | null): boolean =>
  locationCode?.endsWith(WHOLE_LOCATION_SUFFIX) === true;

interface LineEnds {
  from: InventoryTransactionLineEnd | null;
  to: InventoryTransactionLineEnd | null;
}

const pathOf = (
  { from, to }: LineEnds,
  labelOf: (end: InventoryTransactionLineEnd) => string,
): string =>
  [...new Set([from, to].flatMap((end) => (end === null ? [] : [labelOf(end)])))].join(' → ');

export const warehousePathOf = (ends: LineEnds): string => pathOf(ends, (end) => end.warehouseCode);

export const warehouseNamePathOf = (ends: LineEnds): string =>
  pathOf(ends, (end) => `${end.warehouseCode} ${warehouseLocalName(end.warehouseName)}`);

export const locationPathOf = (
  ends: LineEnds,
  labelOf: (location: LocationLabelSource) => string = locationOptionLabel,
): string =>
  pathOf(ends, (end) =>
    isWholeLocation(end.locationCode)
      ? WHOLE_LOCATION_LABEL
      : labelOf({
          locationCode: end.locationCode,
          locationName: null,
          aliasName: end.locationAliasName,
        }),
  );
