import {
  useLocationNameSources,
  useWarehouseReferenceOptions,
} from '../lot-status-history/reference-options';

export const usePlaceNames = (
  warehouseId: number | undefined,
  locationId: number | undefined,
): { warehouse: string | null; location: string | null } => {
  const warehouses = useWarehouseReferenceOptions();
  const locations = useLocationNameSources(warehouseId === undefined ? [] : [warehouseId]);
  const nameOf = (
    entries: readonly { value: string; label: string }[] | undefined,
    id: number | undefined,
  ): string | null =>
    id === undefined
      ? null
      : (entries?.find((entry) => entry.value === String(id))?.label ?? String(id));
  return {
    warehouse: nameOf(warehouses.data?.entries, warehouseId),
    location: nameOf(
      warehouseId === undefined ? undefined : locations.get(warehouseId)?.data?.entries,
      locationId,
    ),
  };
};
