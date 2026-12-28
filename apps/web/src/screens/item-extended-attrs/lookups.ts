import { useQueries, useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchPlantList } from '../../patterns/plant-list';
import { runRequest } from '../../patterns/request';
import { fetchUomList } from '../../patterns/uom-list';
import {
  toRoutingOperationOptions,
  type RoutingRevisionOperations,
} from './routing-operation-options';
import type { LookupEntry, PageMeta } from './types';
import { fetchAllPages } from '../../patterns/fetch-all-pages';

export interface LookupResult {
  entries: LookupEntry[];
  truncated: boolean;
  isError: boolean;
  isLoading: boolean;
}

const EMPTY_ENTRIES: LookupEntry[] = [];

const isTruncated = (page: PageMeta, shown: number): boolean => page.total > shown;

const lookupKeys = {
  uoms: ['item-extended-attrs-lookups', 'uoms'] as const,
  businessUnits: ['item-extended-attrs-lookups', 'business-units'] as const,
  partners: ['item-extended-attrs-lookups', 'partners'] as const,
  processes: ['item-extended-attrs-lookups', 'processes'] as const,
  plants: ['item-extended-attrs-lookups', 'plants'] as const,
  routings: (itemId: number) => ['item-extended-attrs-lookups', 'routings', itemId] as const,
  routingOperations: (routingId: number) =>
    ['item-extended-attrs-lookups', 'routing-operations', routingId] as const,
};

export const useUomOptions = (enabled: boolean): LookupResult =>
  useUomLookup(enabled, (uom) => `${uom.uomCode} · ${uom.uomName}`);

export const useUomCodes = (enabled: boolean): LookupResult =>
  useUomLookup(enabled, (uom) => uom.uomCode);

const useUomLookup = (
  enabled: boolean,
  labelOf: (uom: { uomCode: string; uomName: string }) => string,
): LookupResult => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: lookupKeys.uoms,
    enabled,
    queryFn: (context) => fetchUomList(context, client),
  });

  const data = query.data;

  return {
    entries:
      data?.items.map((item) => ({
        value: String(item.uomId),
        label: labelOf(item),
        isActive: item.isActive,
      })) ?? EMPTY_ENTRIES,
    truncated: data !== undefined && isTruncated(data.page, data.items.length),
    isError: query.isError,
    isLoading: query.isPending,
  };
};

export const useProcessOptions = (enabled: boolean): LookupResult => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: lookupKeys.processes,
    enabled,
    queryFn: ({ signal }) =>
      fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/mdm/processes', {
            params: { query: { includeInactive: true, page, size } },
            signal,
          }),
        ),
      ),
  });

  const data = query.data;

  return {
    entries:
      data?.items.map((item) => ({
        value: String(item.processId),
        label: `${item.processCode} · ${item.processName}`,
        isActive: item.isActive,
        code: item.processCode,
        plantId: item.plantId,
      })) ?? EMPTY_ENTRIES,
    truncated: data !== undefined && isTruncated(data.page, data.items.length),
    isError: query.isError,
    isLoading: query.isPending,
  };
};

export const usePlantOptions = (enabled: boolean): LookupResult => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: lookupKeys.plants,
    enabled,
    queryFn: (context) => fetchPlantList(context, client, { includeInactive: true }),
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
  };
};

export const useRoutingOperationOptions = (
  itemId: number | null,
  enabled: boolean,
): LookupResult & { processByOperation: ReadonlyMap<string, string> } => {
  const { client } = useApiClient();

  const revisions = useQuery({
    queryKey: lookupKeys.routings(itemId ?? 0),
    enabled: enabled && itemId !== null,
    queryFn: ({ signal }) => {
      if (itemId === null) {
        throw new Error('품목을 고르기 전에는 Rev 목록을 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/planning/routings', { params: { query: { itemId } }, signal }),
      );
    },
  });

  const revisionItems = revisions.data?.items ?? [];

  const operationQueries = useQueries({
    queries: revisionItems.map((routing) => ({
      queryKey: lookupKeys.routingOperations(routing.routingId),
      enabled,
      queryFn: ({ signal }) =>
        runRequest(() =>
          client.GET('/planning/routings/{routingId}/operations', {
            params: { path: { routingId: routing.routingId } },
            signal,
          }),
        ),
    })),
  });

  const grouped: RoutingRevisionOperations[] = revisionItems.map((routing, index) => ({
    routingVersion: routing.routingVersion,
    operations: operationQueries[index]?.data?.items ?? null,
  }));

  const options = toRoutingOperationOptions(grouped);

  return {
    entries: options.entries,
    processByOperation: options.processByOperation,
    truncated: options.incomplete && !operationQueries.some((query) => query.isPending),
    isError: revisions.isError,
    isLoading: revisions.isPending || operationQueries.some((query) => query.isPending),
  };
};
