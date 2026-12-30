import {
  getLocation,
  getLocationLineage,
  readEveryPage,
  type components,
} from '@omf-mes/api-client';
import { useQueries, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from './api-context';
import { locationNameOrCode, type LocationLabelSource } from './location-label';
import { runRequest } from './request';

export type Location = components['schemas']['Location'];

export const PUTAWAY_STAGING = 'PUTAWAY_STAGING';
export const WAREHOUSE_WHOLE = 'WAREHOUSE_WHOLE';
export const LOCATION_PATH_SEPARATOR = ' › ';

const LOCATION_PAGE_SIZE = 200;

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
    queryFn: async ({ signal }) => {
      if (warehouseId === null) {
        throw new Error('요청을 고르기 전에는 위치를 조회하지 않습니다.');
      }

      const { rows } = await readEveryPage((page) =>
        runRequest(() =>
          client.GET('/mdm/locations', {
            params: { query: { warehouseId, page, size: LOCATION_PAGE_SIZE } },
            signal,
          }),
        ),
      );

      return rows;
    },
  });
};

export const useZones = (warehouseId: number | null): UseQueryResult<Location[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: locationKeys.zones(warehouseId),
    enabled: warehouseId !== null,
    queryFn: async ({ signal }) => {
      if (warehouseId === null) {
        throw new Error('창고를 고르기 전에는 구역을 조회하지 않습니다.');
      }

      const data = await runRequest(() =>
        client.GET('/mdm/locations', {
          params: { query: { warehouseId, locationLevelCode: 'ZONE', size: 200 } },
          signal,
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
    queryFn: async ({ signal }) => {
      if (warehouseId === null || code === null) {
        throw new Error('요청을 고르고 스캔하기 전에는 위치를 조회하지 않습니다.');
      }

      const data = await runRequest(() =>
        client.GET('/mdm/locations', {
          params: { query: { warehouseId, locationCode: code } },
          signal,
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
    queryFn: async ({ signal }) => {
      if (code === null) {
        throw new Error('스캔하기 전에는 위치를 조회하지 않습니다.');
      }

      const data = await runRequest(() =>
        client.GET('/mdm/locations', { params: { query: { locationCode: code } }, signal }),
      );

      return data.items.find((location) => location.locationCode === code) ?? null;
    },
  });
};

export const useLocation = (locationId: number | null): UseQueryResult<Location> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: locationKeys.byId(locationId),
    enabled: locationId !== null,
    queryFn: async () => {
      if (locationId === null) {
        throw new Error('위치를 가리키기 전에는 조회하지 않습니다.');
      }

      return (await runRequest(() => getLocation(client, locationId))).location;
    },
  });
};

export const useLocationNames = (ids: readonly number[]): ReadonlyMap<number, string> => {
  const { client } = useApiClient();
  const locationIds = [...new Set(ids)];

  return useQueries({
    queries: locationIds.map((locationId) => ({
      queryKey: locationKeys.byId(locationId),
      queryFn: async () => (await runRequest(() => getLocation(client, locationId))).location,
      notifyOnChangeProps: ['data', 'isLoading'],
    })),
    combine: (results) =>
      new Map(
        results.flatMap(({ data, isLoading }, index) => {
          const locationId = locationIds[index];
          if (locationId === undefined) return [];
          if (data !== undefined) return [[locationId, locationNameOrCode(data)] as const];

          return isLoading ? [[locationId, ''] as const] : [];
        }),
      ),
  });
};

export type LocationNameOf = (location: LocationLabelSource & { locationId: number }) => string;

export const useLocationNameOf = (ids: readonly number[]): LocationNameOf => {
  const names = useLocationNames(ids);

  return (location) => names.get(location.locationId) ?? locationNameOrCode(location);
};

export const aliasedPathOf = (path: string, lineage: readonly string[] | undefined): string => {
  const [warehouseName, ...steps] = path.split(LOCATION_PATH_SEPARATOR);

  return lineage?.length === steps.length
    ? [warehouseName, ...lineage].join(LOCATION_PATH_SEPARATOR)
    : path;
};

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
        const lineage = await runRequest(() => getLocationLineage(client, locationId));
        for (const location of lineage) {
          queryClient.setQueryData(locationKeys.byId(location.locationId), location);
        }

        return lineage.map(locationNameOrCode);
      },
    })),
  });

  return (locationId) => results[ids.indexOf(locationId)]?.data;
};
