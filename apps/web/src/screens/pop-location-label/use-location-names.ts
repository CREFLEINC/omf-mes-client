import { useMemo } from 'react';

import { locationMarkerLabel } from '../../patterns/location-label';
import { useLocations } from './queries';

export const useLocationNames = (
  warehouseId: number | null,
): ((locationId: number, locationCode: string) => string) => {
  const { data, isLoading } = useLocations(warehouseId, 'all', '');
  const names = useMemo(
    () => new Map(data?.all.map((each) => [each.locationId, locationMarkerLabel(each)])),
    [data],
  );

  return (locationId, locationCode) => names.get(locationId) ?? (isLoading ? '' : locationCode);
};
