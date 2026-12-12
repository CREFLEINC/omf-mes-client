import { messages } from '@omf-mes/i18n';
import { useQueries } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { masterName } from '../../patterns/master-name';
import { runRequest, toApiError } from '../../patterns/request';

const t = messages.common.reference;

const isNotFound = (error: unknown): boolean => {
  const apiError = toApiError(error);

  return apiError.kind === 'http' && apiError.status === 404;
};

export interface NameLookup {
  labelOf: (id: number | null | undefined) => string;
}

export interface ItemNameParts {
  code: string;
  name: string;
}

export interface ItemNameLookup extends NameLookup {
  partsOf: (itemId: number | null | undefined) => ItemNameParts | null;
}

type Client = ReturnType<typeof useApiClient>['client'];

const describe = (
  result: { isPending: boolean; isError: boolean; error: unknown } | undefined,
  label: string | undefined,
): string => {
  if (result === undefined || result.isPending) return t.loading;
  if (result.isError) return isNotFound(result.error) ? t.unknown : t.failed;

  return label ?? t.unknown;
};

const uniqueOf = (ids: readonly (number | null | undefined)[]): number[] =>
  [...new Set(ids.filter((id): id is number => id !== null && id !== undefined))].sort(
    (left, right) => left - right,
  );

export const useItemNames = (itemIds: readonly (number | null | undefined)[]): ItemNameLookup => {
  const { client } = useApiClient();
  const ids = uniqueOf(itemIds);

  const results = useQueries({
    queries: ids.map((itemId) => ({
      queryKey: ['oqc-inspection', 'item-name', itemId] as const,
      queryFn: () => fetchItemParts(client, itemId),
      retry: false,
      staleTime: Infinity,
    })),
  });

  const resultOf = (id: number | null | undefined) => {
    if (id === null || id === undefined) return undefined;

    const index = ids.indexOf(id);

    return index === -1 ? undefined : results[index];
  };

  return {
    labelOf: (id) => {
      if (id === null || id === undefined) return t.empty;

      const result = resultOf(id);
      const parts = result?.data;

      return describe(result, parts === undefined ? undefined : `${parts.code} · ${parts.name}`);
    },
    partsOf: (id) => resultOf(id)?.data ?? null,
  };
};

const fetchItemParts = async (client: Client, itemId: number): Promise<ItemNameParts> => {
  const data = await runRequest(() =>
    client.GET('/mdm/items/{itemId}', { params: { path: { itemId } } }),
  );

  const item = data.item;

  return { code: item.itemCode, name: masterName(item, item.itemName) };
};

export const useLotNumbers = (lotIds: readonly (number | null | undefined)[]): NameLookup => {
  const { client } = useApiClient();
  const ids = uniqueOf(lotIds);

  const results = useQueries({
    queries: ids.map((lotId) => ({
      queryKey: ['oqc-inspection', 'lot-no', lotId] as const,
      queryFn: () => fetchLotNo(client, lotId),
      retry: false,
      staleTime: Infinity,
    })),
  });

  return {
    labelOf: (id) => {
      if (id === null || id === undefined) return t.empty;

      const index = ids.indexOf(id);
      const result = index === -1 ? undefined : results[index];

      return describe(result, result?.data);
    },
  };
};

const fetchLotNo = async (client: Client, lotId: number): Promise<string> => {
  const data = await runRequest(() =>
    client.GET('/trace/lots/{lotId}', { params: { path: { lotId } } }),
  );

  return data.lot.lotNo;
};
