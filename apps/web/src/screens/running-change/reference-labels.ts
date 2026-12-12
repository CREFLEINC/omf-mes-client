import type { ApiClient } from '@omf-mes/api-client';
import { useQueries, useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';

type Client = ApiClient['client'];

export const referenceLabelKeys = {
  item: (itemId: number) => ['running-change', 'item', itemId] as const,
  lot: (lotId: number) => ['running-change', 'lot', lotId] as const,
  uoms: ['running-change', 'uoms'] as const,
};

const fetchItemCode = async (client: Client, itemId: number): Promise<string> => {
  const data = await runRequest(() =>
    client.GET('/mdm/items/{itemId}', { params: { path: { itemId } } }),
  );

  return data.item.itemCode;
};

const fetchLotNo = async (client: Client, lotId: number): Promise<string> => {
  const data = await runRequest(() =>
    client.GET('/trace/lots/{lotId}', { params: { path: { lotId } } }),
  );

  return data.lot.lotNo;
};

interface UomView {
  code: string;
  decimalScale: number;
}

const fetchUoms = async (client: Client): Promise<Map<number, UomView>> => {
  const data = await runRequest(() =>
    client.GET('/mdm/uoms', { params: { query: { size: 200 } } }),
  );

  return new Map(
    data.items.map((uom) => [uom.uomId, { code: uom.uomCode, decimalScale: uom.decimalScale }]),
  );
};

export interface ReferenceLabels {
  describeItem: (itemId: number) => string;
  describeLot: (lotId: number) => string;
  describeUom: (uomId: number) => string;
  allowsDecimal: (uomId: number | null) => boolean;
}

export const useReferenceLabels = (
  itemIds: readonly number[],
  lotIds: readonly number[],
): ReferenceLabels => {
  const { client } = useApiClient();

  const distinctItems = [...new Set(itemIds)];
  const distinctLots = [...new Set(lotIds)];

  const itemQueries = useQueries({
    queries: distinctItems.map((itemId) => ({
      queryKey: referenceLabelKeys.item(itemId),
      queryFn: () => fetchItemCode(client, itemId),
    })),
  });

  const lotQueries = useQueries({
    queries: distinctLots.map((lotId) => ({
      queryKey: referenceLabelKeys.lot(lotId),
      queryFn: () => fetchLotNo(client, lotId),
    })),
  });

  const uoms = useQuery({
    queryKey: referenceLabelKeys.uoms,
    queryFn: () => fetchUoms(client),
  });

  const itemCodes = new Map(
    distinctItems.flatMap((itemId, index) => {
      const code = itemQueries[index]?.data;

      return code === undefined ? [] : [[itemId, code] as const];
    }),
  );

  const lotNos = new Map(
    distinctLots.flatMap((lotId, index) => {
      const lotNo = lotQueries[index]?.data;

      return lotNo === undefined ? [] : [[lotId, lotNo] as const];
    }),
  );

  return {
    describeItem: (itemId) => itemCodes.get(itemId) ?? String(itemId),
    describeLot: (lotId) => lotNos.get(lotId) ?? String(lotId),
    describeUom: (uomId) => uoms.data?.get(uomId)?.code ?? '',
    allowsDecimal: (uomId) =>
      uomId === null ? false : (uoms.data?.get(uomId)?.decimalScale ?? 0) > 0,
  };
};
