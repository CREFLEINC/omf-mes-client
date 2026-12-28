import { messages } from '@omf-mes/i18n';
import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import { fetchPlantList } from '../../patterns/plant-list';
import { runRequest } from '../../patterns/request';
import type { LookupEntry, PageMeta } from './types';

const t = messages.downtimeSummary;

export interface LookupResult {
  entries: LookupEntry[];
  truncated: boolean;
  isError: boolean;
  isLoading: boolean;
  refetch: () => void;
}

const EMPTY_ENTRIES: LookupEntry[] = [];

const isTruncated = (page: PageMeta, shown: number): boolean => page.total > shown;

export const lookupNote = (lookup: LookupResult, name: string): string | undefined => {
  if (lookup.isError) return t.filters.lookupFailed(name);
  if (lookup.truncated) return t.filters.lookupTruncated(name);

  return undefined;
};

export const lookupKeys = {
  plants: ['downtime-summary-lookups', 'plants'] as const,
  equipmentGroups: (plantId: number | undefined) =>
    ['downtime-summary-lookups', 'equipment-groups', plantId ?? null] as const,
  equipments: (plantId: number | undefined) =>
    ['downtime-summary-lookups', 'equipments', plantId ?? null] as const,
};

export const usePlantOptions = (): LookupResult => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: lookupKeys.plants,
    queryFn: (context) => fetchPlantList(context, client, { includeInactive: false }),
  });

  const data = query.data;

  return {
    entries:
      data?.items.map((item) => ({
        value: String(item.plantId),
        label: `${item.plantCode} · ${item.plantName}`,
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

export const useEquipmentGroupOptions = (plantId: number | undefined): LookupResult => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: lookupKeys.equipmentGroups(plantId),
    queryFn: ({ signal }) =>
      fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/mdm/equipment-groups', {
            params: { query: { ...(plantId === undefined ? {} : { plantId }), page, size } },
            signal,
          }),
        ),
      ),
  });

  const data = query.data;

  return {
    entries:
      data?.items.map((item) => ({
        value: String(item.equipmentGroupId),
        label: `${item.groupCode} · ${item.groupName}`,
        isActive: item.isActive,
      })) ?? EMPTY_ENTRIES,
    truncated: data?.truncated ?? false,
    isError: query.isError,
    isLoading: query.isPending,
    refetch: () => {
      void query.refetch();
    },
  };
};

export const useEquipmentOptions = (plantId: number | undefined): LookupResult => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: lookupKeys.equipments(plantId),
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/mdm/equipments', {
          params: { query: plantId === undefined ? {} : { plantId } },
          signal,
        }),
      ),
  });

  const data = query.data;

  return {
    entries:
      data?.items.map((item) => ({
        value: String(item.equipmentId),
        label: `${item.equipmentCode} · ${item.equipmentName}`,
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
