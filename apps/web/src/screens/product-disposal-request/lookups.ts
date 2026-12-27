import { getItem } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueries, useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import type { LookupEntry, LookupSource } from '../../patterns/lookup-display';
import { masterName } from '../../patterns/master-name';
import { runRequest, toApiError } from '../../patterns/request';
import type { SharedMasterReader } from '../../patterns/shared-master-list';
import { fetchUomList } from '../../patterns/uom-list';
import { fetchCodeValueList } from '../../patterns/code-value-list';

const EMPTY_ENTRIES: LookupEntry[] = [];

const nameOr = (value: string): string =>
  value.trim() === '' ? messages.common.reference.unknown : value;

const useLookup = (
  key: string,
  load: (reader: SharedMasterReader) => Promise<LookupEntry[]>,
): LookupSource => {
  const query = useQuery({ queryKey: ['product-disposal-lookups', key], queryFn: load });

  return {
    entries: query.data ?? EMPTY_ENTRIES,
    isError: query.isError,
    isLoading: query.isPending,
  };
};

const isNotFound = (error: unknown): boolean => {
  const apiError = toApiError(error);

  return apiError.kind === 'http' && apiError.status === 404;
};

const PENDING_SOURCE: LookupSource = { entries: EMPTY_ENTRIES, isError: false, isLoading: true };

export interface ItemNameLookup {
  of: (itemId: number) => LookupSource;
  isError: boolean;
  refetch: () => void;
}

export const useItemNames = (itemIds: readonly (number | null)[]): ItemNameLookup => {
  const { client } = useApiClient();
  const uniqueIds = [...new Set(itemIds.filter((id): id is number => id !== null))].sort(
    (left, right) => left - right,
  );

  const results = useQueries({
    queries: uniqueIds.map((itemId) => ({
      queryKey: ['product-disposal-lookups', 'item-name', itemId] as const,
      queryFn: () => runRequest(() => getItem(client, itemId)),
    })),
  });

  return {
    of: (itemId) => {
      const index = uniqueIds.indexOf(itemId);
      const result = index === -1 ? undefined : results[index];

      if (result === undefined) return PENDING_SOURCE;

      const item = result.data?.item;

      return {
        entries:
          item === undefined
            ? EMPTY_ENTRIES
            : [
                {
                  value: String(itemId),
                  label: `${item.itemCode} · ${nameOr(masterName(item, item.itemName))}`,
                  isActive: item.isActive,
                },
              ],
        isError: result.isError && !isNotFound(result.error),
        isLoading: result.isPending,
      };
    },
    isError: results.some((result) => result.isError && !isNotFound(result.error)),
    refetch: () => {
      for (const result of results) void result.refetch();
    },
  };
};

export const useUomLookup = (): LookupSource => {
  const { client } = useApiClient();

  return useLookup('uoms', async (reader) => {
    const data = await fetchUomList(reader, client);

    return data.items.map((uom) => ({
      value: String(uom.uomId),
      label: nameOr(uom.uomCode),
      isActive: uom.isActive,
    }));
  });
};

const useCodeValues = (codeGroupCode: string): LookupSource => {
  const { client } = useApiClient();

  return useLookup(`code-values:${codeGroupCode}`, async (reader) => {
    const data = await fetchCodeValueList(reader, client, { codeGroupCode });

    return data.items.map((value) => ({
      value: value.code,
      label: nameOr(value.codeName),
      isActive: true,
    }));
  });
};

export const useIssueTypeCodes = (): LookupSource => useCodeValues('ISSUE_TYPE');
export const useIssueReasonCodes = (): LookupSource => useCodeValues('GOODS_ISSUE_REASON');
