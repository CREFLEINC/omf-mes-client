import { locationShownName, type LocationLabelSource } from '@omf-mes/domain';
import { messages } from '@omf-mes/i18n';

export {
  locationNameWithCode as locationOptionLabel,
  type LocationLabelSource,
} from '@omf-mes/domain';

const systemLocationName = (locationCode: string): string | null => {
  const names = messages.warehouseLocation.values.systemRoles;

  if (/(^|-)SYS-WHOLE$/u.test(locationCode)) return names.WAREHOUSE_WHOLE;
  if (/(^|-)SYS-STAGING$/u.test(locationCode)) return names.PUTAWAY_STAGING;

  return null;
};

export const locationMarkerLabel = (location: LocationLabelSource): string =>
  locationShownName(location) ||
  (systemLocationName(location.locationCode) ?? location.locationCode);
