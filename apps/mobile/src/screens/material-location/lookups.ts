import { useQueries, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import {
  locationLabel,
  locationShownName,
  type LocationLabelSource,
} from '../../patterns/location-label';
import { runRequest } from '../../patterns/request';
import type { InventoryBalance } from './queries';

type Client = ReturnType<typeof useApiClient>['client'];

export type ReferenceState =
  | { kind: 'empty' }
  | { kind: 'named'; label: string }
  | { kind: 'unknown' }
  | { kind: 'loading' }
  | { kind: 'failed' };

export type ReferenceResolver = (id: number | null | undefined) => ReferenceState;

export interface ReferenceNames {
  warehouse: ReferenceResolver;
  location: ReferenceResolver;
  item: ReferenceResolver;
  itemName: (id: number | null | undefined) => string | null;
  uom: ReferenceResolver;
}

export const placeOf = (location: LocationLabelSource): { main: string; sub: string | null } => {
  const shown = locationShownName(location);

  return shown === ''
    ? { main: location.locationCode, sub: null }
    : { main: shown, sub: location.locationCode };
};

export const lookupKeys = {
  item: (id: number) => ['material-location-item', id] as const,
  uoms: () => ['material-location-uoms'] as const,
};

interface ItemLabel {
  itemCode: string;
  itemName: string;
}

const fetchItem = async (client: Client, itemId: number): Promise<ItemLabel> => {
  const data = await runRequest(() =>
    client.GET('/mdm/items/{itemId}', { params: { path: { itemId } } }),
  );

  return { itemCode: data.item.itemCode, itemName: data.item.itemName };
};

const fromLabels = (labels: Map<number, string>): ReferenceResolver => {
  return (id) => {
    if (id === null || id === undefined) {
      return { kind: 'empty' };
    }

    const label = labels.get(id);

    return label === undefined ? { kind: 'unknown' } : { kind: 'named', label };
  };
};

const useItemNames = (
  ids: number[],
): { code: ReferenceResolver; name: (id: number) => string | null } => {
  const { client } = useApiClient();
  const results = useQueries({
    queries: ids.map((id) => ({
      queryKey: lookupKeys.item(id),
      queryFn: () => fetchItem(client, id),
    })),
  });
  const byId = new Map<number, UseQueryResult<ItemLabel>>(
    ids
      .map((id, index) => [id, results[index]] as const)
      .filter((entry): entry is [number, UseQueryResult<ItemLabel>] => entry[1] !== undefined),
  );

  const code: ReferenceResolver = (id) => {
    if (id === null || id === undefined) {
      return { kind: 'empty' };
    }

    const result = byId.get(id);

    if (result === undefined) {
      return { kind: 'unknown' };
    }

    if (result.isError) {
      return { kind: 'failed' };
    }

    return result.data === undefined
      ? { kind: 'loading' }
      : { kind: 'named', label: result.data.itemCode };
  };

  return { code, name: (id) => byId.get(id)?.data?.itemName ?? null };
};

const useUomNames = (enabled: boolean): ReferenceResolver => {
  const { client } = useApiClient();
  const results = useQueries({
    queries: [
      {
        queryKey: lookupKeys.uoms(),
        enabled,
        queryFn: async () => {
          const data = await runRequest(() =>
            client.GET('/mdm/uoms', { params: { query: { includeInactive: true } } }),
          );

          return new Map(data.items.map((uom) => [uom.uomId, uom.uomCode]));
        },
      },
    ],
  });
  const result = results[0];

  return (id) => {
    if (id === null || id === undefined) {
      return { kind: 'empty' };
    }

    if (result === undefined || result.isError) {
      return { kind: 'failed' };
    }

    if (result.data === undefined) {
      return { kind: 'loading' };
    }

    const label = result.data.get(id);

    return label === undefined ? { kind: 'unknown' } : { kind: 'named', label };
  };
};

export const useReferenceNames = (
  balances: InventoryBalance[],
  itemId?: number | null,
): ReferenceNames => {
  const warehouseNames = new Map<number, string>();
  const locationLabels = new Map<number, string>();
  const itemCodes = new Map<number, string>();
  const itemNames = new Map<number, string>();

  for (const balance of balances) {
    if (
      balance.warehouseId !== null &&
      balance.warehouseId !== undefined &&
      balance.warehouseName !== null &&
      balance.warehouseName !== undefined
    ) {
      warehouseNames.set(balance.warehouseId, balance.warehouseName);
    }

    if (
      balance.locationId !== null &&
      balance.locationId !== undefined &&
      balance.locationCode !== null &&
      balance.locationCode !== undefined
    ) {
      locationLabels.set(
        balance.locationId,
        locationLabel({
          locationCode: balance.locationCode,
          locationName: balance.locationName,
          aliasName: balance.locationAliasName,
        }),
      );
    }

    if (balance.itemName !== undefined) {
      itemNames.set(balance.itemId, balance.itemName);
    }

    if (balance.itemCode !== undefined) {
      itemCodes.set(balance.itemId, balance.itemCode);
    }
  }

  const missingItemIds =
    itemId === null || itemId === undefined || itemCodes.has(itemId) ? [] : [itemId];
  const fetchedItem = useItemNames(missingItemIds);
  const fromBalances = fromLabels(itemCodes);
  const scanned = balances.length > 0 || missingItemIds.length > 0;

  return {
    warehouse: fromLabels(warehouseNames),
    location: fromLabels(locationLabels),
    item: (id) => {
      const found = fromBalances(id);

      return found.kind === 'unknown' ? fetchedItem.code(id) : found;
    },
    itemName: (id) =>
      id === null || id === undefined ? null : (itemNames.get(id) ?? fetchedItem.name(id)),
    uom: useUomNames(scanned),
  };
};
