import { getItem } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueries, useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import { masterName } from '../../patterns/master-name';
import { runRequest, toApiError } from '../../patterns/request';
import type { LookupEntry, PageMeta } from './types';

const t = messages.inboundSchedule;

export interface ReferenceSource {
  entries: readonly LookupEntry[];
  isError: boolean;
  isLoading: boolean;
}

export interface LookupResult extends ReferenceSource {
  entries: LookupEntry[];
  truncated: boolean;
  refetch: () => void;
}

export type ReferenceState =
  | { kind: 'named'; label: string; code?: string; name?: string }
  | { kind: 'unknown' }
  | { kind: 'loading' }
  | { kind: 'failed' };

export const toReference = (
  source: ReferenceSource,
  id: number | null | undefined,
): ReferenceState => {
  if (source.isError) return { kind: 'failed' };
  if (source.isLoading) return { kind: 'loading' };
  if (id === null || id === undefined) return { kind: 'unknown' };

  const entry = source.entries.find((candidate) => candidate.value === String(id));
  if (entry === undefined) return { kind: 'unknown' };

  return entry.code === undefined
    ? { kind: 'named', label: entry.label }
    : { kind: 'named', label: entry.label, code: entry.code, name: entry.name ?? '' };
};

export const describeReference = (state: ReferenceState): string => {
  switch (state.kind) {
    case 'named':
      return state.label;
    case 'unknown':
      return t.values.unknown;
    case 'loading':
      return t.values.referenceLoading;
    case 'failed':
      return t.values.referenceFailed;
  }
};

const EMPTY_ENTRIES: LookupEntry[] = [];

const isTruncated = (page: PageMeta, shown: number): boolean => page.total > shown;

export const lookupNote = (lookup: LookupResult): string | undefined => {
  if (lookup.isError) return t.filters.lookupFailed;
  if (lookup.truncated) return t.filters.lookupTruncated;

  return undefined;
};

export const lookupKeys = {
  plants: ['po-board-lookups', 'plants'] as const,
  itemName: (itemId: number) => ['po-board-lookups', 'item', itemId] as const,
  storageLocations: ['po-board-lookups', 'code', 'SL_TYPE'] as const,
};

export const usePlantOptions = (): LookupResult => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: lookupKeys.plants,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/mdm/plants', { params: { query: { includeInactive: true } }, signal }),
      ),
  });

  const data = query.data;

  return {
    entries:
      data?.items.map((item) => ({
        value: String(item.plantId),
        label: `${item.plantCode} · ${item.plantName}`,
        isActive: item.isActive,
        code: item.plantCode,
        name: item.plantName,
      })) ?? EMPTY_ENTRIES,
    truncated: data !== undefined && isTruncated(data.page, data.items.length),
    isError: query.isError,
    isLoading: query.isPending,
    refetch: () => {
      void query.refetch();
    },
  };
};

const isNotFound = (error: unknown): boolean => {
  const apiError = toApiError(error);

  return apiError.kind === 'http' && apiError.status === 404;
};

export interface ItemNameLookup {
  of: (itemId: number) => ReferenceState;
  isError: boolean;
  refetch: () => void;
}

type Client = ReturnType<typeof useApiClient>['client'];

interface ItemName {
  code: string;
  name: string;
}

const fetchItemName = async (client: Client, itemId: number): Promise<ItemName> => {
  const data = await runRequest(() => getItem(client, itemId));

  const item = data.item;

  return { code: item.itemCode, name: masterName(item, item.itemName) };
};

export const useItemNames = (itemIds: readonly number[]): ItemNameLookup => {
  const { client } = useApiClient();

  const uniqueIds = [...new Set(itemIds)];

  const results = useQueries({
    queries: uniqueIds.map((itemId) => ({
      queryKey: lookupKeys.itemName(itemId),
      queryFn: () => fetchItemName(client, itemId),
    })),
  });

  return {
    of: (itemId) => {
      const index = uniqueIds.indexOf(itemId);
      const result = index === -1 ? undefined : results[index];

      if (result === undefined) return { kind: 'loading' };
      if (result.isError)
        return isNotFound(result.error) ? { kind: 'unknown' } : { kind: 'failed' };

      return result.data === undefined
        ? { kind: 'loading' }
        : {
            kind: 'named',
            label: `${result.data.code} · ${result.data.name}`,
            code: result.data.code,
            name: result.data.name,
          };
    },
    isError: results.some((result) => result.isError && !isNotFound(result.error)),
    refetch: () => {
      for (const result of results) void result.refetch();
    },
  };
};

export const useStorageLocationNames = (): ((code: string | null) => string) => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: lookupKeys.storageLocations,
    queryFn: async ({ signal }) => {
      const data = await fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/mdm/code-values', {
            params: { query: { codeGroupCode: 'SL_TYPE', includeInactive: true, page, size } },
            signal,
          }),
        ),
      );

      return new Map(data.items.map((value) => [value.code, masterName(value, value.codeName)]));
    },
  });

  const names = query.data;

  return (code) => {
    if (code === null || code.trim() === '') return t.values.empty;

    return names?.get(code) ?? code;
  };
};
