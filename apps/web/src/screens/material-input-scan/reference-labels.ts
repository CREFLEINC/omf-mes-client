import type { ApiClient } from '@omf-mes/api-client';
import { useQueries, useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';

type Client = ApiClient['client'];

export const referenceLabelKeys = {
  item: (itemId: number) => ['material-input-scan', 'item', itemId] as const,
  uoms: ['material-input-scan', 'uoms'] as const,
};

const fetchItemCode = async (client: Client, itemId: number): Promise<string> => {
  const data = await runRequest(() =>
    client.GET('/mdm/items/{itemId}', { params: { path: { itemId } } }),
  );

  return data.item.itemCode;
};

interface UomFacts {
  code: string;
  decimalScale: number;
}

const fetchUoms = async (client: Client): Promise<Map<number, UomFacts>> => {
  const data = await runRequest(() =>
    client.GET('/mdm/uoms', { params: { query: { size: 200 } } }),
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
  describeUom: (uomId: number) => string;
  decimalScaleOf: (uomId: number) => number | undefined;
}

export const useReferenceLabels = (itemIds: readonly number[]): ReferenceLabels => {
  const { client } = useApiClient();

  const distinct = [...new Set(itemIds)];

  const itemQueries = useQueries({
    queries: distinct.map((itemId) => ({
      queryKey: referenceLabelKeys.item(itemId),
      queryFn: () => fetchItemCode(client, itemId),
    })),
  });

  const uoms = useQuery({
    queryKey: referenceLabelKeys.uoms,
    queryFn: () => fetchUoms(client),
  });

  const itemCodes = new Map(
    distinct.flatMap((itemId, index) => {
      const code = itemQueries[index]?.data;

      return code === undefined ? [] : [[itemId, code] as const];
    }),
  );

  return {
    describeItem: (itemId) => itemCodes.get(itemId) ?? String(itemId),
    describeUom: (uomId) => uoms.data?.get(uomId)?.code ?? '',
    decimalScaleOf: (uomId) => uoms.data?.get(uomId)?.decimalScale,
  };
};
