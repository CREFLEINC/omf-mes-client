import type { ApiClient, components } from '@omf-mes/api-client';
import { useQueries, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from './api-context';
import { locationShownName } from './location-label';
import { runRequest } from './request';

export type Location = components['schemas']['Location'];

export const PUTAWAY_STAGING = 'PUTAWAY_STAGING';
export const WAREHOUSE_WHOLE = 'WAREHOUSE_WHOLE';
export const LOCATION_PATH_SEPARATOR = ' › ';

export const isDividingLocation = (location: Location): boolean =>
  location.isActive && location.systemRoleCode === null;

export const isWarehouseWhole = (location: Location): boolean =>
  location.systemRoleCode === WAREHOUSE_WHOLE;

export const isStockableLocation = (location: Location): boolean =>
  location.isLeaf && location.systemRoleCode !== PUTAWAY_STAGING;

export const locationKeys = {
  inWarehouse: (warehouseId: number | null) => ['locations', warehouseId] as const,
  zones: (warehouseId: number | null) => ['locations', warehouseId, 'ZONE'] as const,
  byId: (locationId: number | null) => ['location', locationId] as const,
  lineage: (locationId: number) => ['location-lineage', locationId] as const,
  byCode: (warehouseId: number | null, code: string | null) =>
    ['location-by-code', warehouseId, code] as const,
};

export const useLocations = (warehouseId: number | null): UseQueryResult<Location[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: locationKeys.inWarehouse(warehouseId),
    enabled: warehouseId !== null,
    queryFn: async () => {
      if (warehouseId === null) {
        throw new Error('요청을 고르기 전에는 위치를 조회하지 않습니다.');
      }

      const data = await runRequest(() =>
        client.GET('/mdm/locations', { params: { query: { warehouseId, size: 200 } } }),
      );

      return data.items;
    },
  });
};

export const useZones = (warehouseId: number | null): UseQueryResult<Location[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: locationKeys.zones(warehouseId),
    enabled: warehouseId !== null,
    queryFn: async () => {
      if (warehouseId === null) {
        throw new Error('창고를 고르기 전에는 구역을 조회하지 않습니다.');
      }

      const data = await runRequest(() =>
        client.GET('/mdm/locations', {
          params: { query: { warehouseId, locationLevelCode: 'ZONE', size: 200 } },
        }),
      );

      return data.items;
    },
  });
};

export const wholeOf = (zones: Location[]): Location | null => zones.find(isWarehouseWhole) ?? null;

export const shipTargetOf = (zones: Location[]): Location | null =>
  zones.find((zone) => zone.isActive && isWarehouseWhole(zone)) ??
  zones.find((zone) => zone.isActive && zone.systemRoleCode === PUTAWAY_STAGING) ??
  null;

export const useLocationByCode = (
  warehouseId: number | null,
  code: string | null,
): UseQueryResult<Location | null> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: locationKeys.byCode(warehouseId, code),
    enabled: warehouseId !== null && code !== null,
    queryFn: async () => {
      if (warehouseId === null || code === null) {
        throw new Error('요청을 고르고 스캔하기 전에는 위치를 조회하지 않습니다.');
      }

      const data = await runRequest(() =>
        client.GET('/mdm/locations', {
          params: { query: { warehouseId, locationCode: code } },
        }),
      );

      return data.items.find((location) => location.locationCode === code) ?? null;
    },
  });
};

export const useLocationByCodeAnywhere = (code: string | null): UseQueryResult<Location | null> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: locationKeys.byCode(null, code),
    enabled: code !== null,
    queryFn: async () => {
      if (code === null) {
        throw new Error('스캔하기 전에는 위치를 조회하지 않습니다.');
      }

      const data = await runRequest(() =>
        client.GET('/mdm/locations', { params: { query: { locationCode: code } } }),
      );

      return data.items.find((location) => location.locationCode === code) ?? null;
    },
  });
};

const fetchLocation = async (client: ApiClient['client'], locationId: number): Promise<Location> =>
  (
    await runRequest(() =>
      client.GET('/mdm/locations/{locationId}', { params: { path: { locationId } } }),
    )
  ).location;

export const useLocation = (locationId: number | null): UseQueryResult<Location> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: locationKeys.byId(locationId),
    enabled: locationId !== null,
    queryFn: async () => {
      if (locationId === null) {
        throw new Error('위치를 가리키기 전에는 조회하지 않습니다.');
      }

      return fetchLocation(client, locationId);
    },
  });
};

export const aliasedPathOf = (path: string, lineage: readonly string[] | undefined): string => {
  const [warehouseName, ...steps] = path.split(LOCATION_PATH_SEPARATOR);

  return lineage?.length === steps.length
    ? [warehouseName, ...lineage].join(LOCATION_PATH_SEPARATOR)
    : path;
};

const MAX_LOCATION_DEPTH = 10;
const LINEAGE_FRESH_MS = 5 * 60_000;

export const useLocationLineages = (
  locationIds: readonly number[],
): ((locationId: number) => string[] | undefined) => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const ids = [...new Set(locationIds)];
  const results = useQueries({
    queries: ids.map((locationId) => ({
      queryKey: locationKeys.lineage(locationId),
      staleTime: LINEAGE_FRESH_MS,
      queryFn: async () => {
        const names: string[] = [];
        let nextId: number | null = locationId;

        while (nextId !== null && names.length < MAX_LOCATION_DEPTH) {
          const id: number = nextId;
          const location: Location = await queryClient.fetchQuery({
            queryKey: locationKeys.byId(id),
            queryFn: () => fetchLocation(client, id),
            staleTime: LINEAGE_FRESH_MS,
          });

          names.unshift(locationShownName(location) || location.locationCode);
          nextId = location.parentLocationId ?? null;
        }

        return names;
      },
    })),
  });

  return (locationId) => results[ids.indexOf(locationId)]?.data;
};
