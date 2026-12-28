import { getItem, type ApiClient } from '@omf-mes/api-client';
import { useQueries, useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import { fetchAllPages } from '../../patterns/fetch-all-pages';

type Client = ApiClient['client'];

export const referenceLabelKeys = {
  item: (itemId: number) => ['material-input-scan', 'item', itemId] as const,
  uoms: ['material-input-scan', 'uoms'] as const,
};

interface ItemFacts {
  code: string;
  name: string;
}

const fetchItem = async (client: Client, itemId: number): Promise<ItemFacts> => {
  const data = await runRequest(() => getItem(client, itemId));

  return { code: data.item.itemCode, name: data.item.itemName };
};

interface UomFacts {
  code: string;
  decimalScale: number;
}

const fetchUoms = async (client: Client, signal?: AbortSignal): Promise<Map<number, UomFacts>> => {
  const data = await fetchAllPages((page, size) =>
    runRequest(() => client.GET('/mdm/uoms', { params: { query: { page, size } }, signal })),
  );

  return new Map(
    data.items.map((uom) => [
      uom.uomId,
      { code: uom.uomCode, decimalScale: uom.decimalScale ?? 0 },
    ]),
  );
};

export interface ReferenceLabels {
  describeItem: (itemId: number) => string;
  nameOfItem: (itemId: number) => string | undefined;
  describeUom: (uomId: number) => string;
  decimalScaleOf: (uomId: number) => number | undefined;
}

export const useReferenceLabels = (itemIds: readonly number[]): ReferenceLabels => {
  const { client } = useApiClient();

  const distinct = [...new Set(itemIds)];

  const itemQueries = useQueries({
    queries: distinct.map((itemId) => ({
      queryKey: referenceLabelKeys.item(itemId),
      queryFn: () => fetchItem(client, itemId),
    })),
  });

  const uoms = useQuery({
    queryKey: referenceLabelKeys.uoms,
    queryFn: ({ signal }) => fetchUoms(client, signal),
  });

  const items = new Map(
    distinct.flatMap((itemId, index) => {
      const item = itemQueries[index]?.data;

      return item === undefined ? [] : [[itemId, item] as const];
    }),
  );

  return {
    describeItem: (itemId) => items.get(itemId)?.code ?? String(itemId),
    nameOfItem: (itemId) => items.get(itemId)?.name,
    describeUom: (uomId) => uoms.data?.get(uomId)?.code ?? '',
    decimalScaleOf: (uomId) => uoms.data?.get(uomId)?.decimalScale,
  };
};
