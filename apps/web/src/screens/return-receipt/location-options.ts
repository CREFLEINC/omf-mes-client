import type { SelectOption, SelectOptionGroup } from '@crefle/web-ui';

import { locationOptionLabel } from '../../patterns/location-label';
import type { LocationView } from './types';

export type LocationSelectItem = SelectOption | SelectOptionGroup;

export const isLocationGroup = (item: LocationSelectItem | undefined): item is SelectOptionGroup =>
  item !== undefined && 'options' in item;

const labelOf = (location: LocationView): string => locationOptionLabel(location);

const groupParentOf = (
  location: LocationView,
  byId: ReadonlyMap<number, LocationView>,
): LocationView | null => {
  const parentId = location.parentLocationId;

  if (parentId === null || parentId === location.locationId) return null;

  return byId.get(parentId) ?? null;
};

export const toLocationOptions = (locations: readonly LocationView[]): LocationSelectItem[] => {
  const byId = new Map(locations.map((location) => [location.locationId, location]));

  const items: LocationSelectItem[] = [];
  const groupByParentId = new Map<number, SelectOptionGroup>();

  for (const location of locations) {
    const option: SelectOption = { value: String(location.locationId), label: labelOf(location) };
    const parent = groupParentOf(location, byId);

    if (parent === null) {
      items.push(option);
      continue;
    }

    const existing = groupByParentId.get(parent.locationId);

    if (existing !== undefined) {
      existing.options.push(option);
      continue;
    }

    const group: SelectOptionGroup = { label: labelOf(parent), options: [option] };

    groupByParentId.set(parent.locationId, group);
    items.push(group);
  }

  return items;
};
