import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import type { LookupEntry, PageMeta } from './types';

export interface PlantLookupResult {
  entries: LookupEntry[];
  truncated: boolean;
  isError: boolean;
  isLoading: boolean;
  refetch: () => void;
}

const EMPTY_ENTRIES: LookupEntry[] = [];

const isTruncated = (page: PageMeta, shown: number): boolean => page.total > shown;

export interface DataScope {
  businessUnitId: number;
  plantId?: number;
}

export const inDataScope = (
  plant: { plantId: number; businessUnitId?: number | null },
  scopes: readonly DataScope[],
): boolean =>
  scopes.length === 0 ||
  scopes.some((scope) =>
    scope.plantId !== undefined
      ? scope.plantId === plant.plantId
      : scope.businessUnitId === plant.businessUnitId,
  );

export const lookupKeys = {
  plants: ['dashboard-lookups', 'plants'] as const,
};

export const usePlantOptions = (
  scopes: readonly DataScope[],
  nameOnly = false,
): PlantLookupResult => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: lookupKeys.plants,
    queryFn: ({ signal }) =>
      runRequest(() => client.GET('/mdm/plants', { params: { query: {} }, signal })),
  });

  const data = query.data;

  return {
    entries:
      data?.items
        .filter((item) => inDataScope(item, scopes))
        .map((item) => ({
          value: String(item.plantId),
          label: nameOnly ? item.plantName : `${item.plantCode} · ${item.plantName}`,
          isActive: item.isActive,
        })) ?? EMPTY_ENTRIES,
    truncated: data !== undefined && isTruncated(data.page, data.items.length),
    isError: query.isError,
    isLoading: query.isPending,
    refetch: () => {
      void query.refetch();
    },
  };
};
