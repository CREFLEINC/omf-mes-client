import { useQueries } from '@tanstack/react-query';

import { useApiClient } from './api-context';
import type { ReferenceResolver } from './reference';
import { runRequest } from './request';

type Client = ReturnType<typeof useApiClient>['client'];

const lotNoKey = (lotId: number) => ['lot-no', lotId] as const;

const fetchLotNo = async (client: Client, lotId: number): Promise<string> => {
  const data = await runRequest(() =>
    client.GET('/trace/lots/{lotId}', { params: { path: { lotId } } }),
  );

  return data.lot.lotNo;
};

export const useLotNos = (lots: readonly number[]): ReferenceResolver => {
  const { client } = useApiClient();
  const lotIds = [...new Set(lots)];

  const results = useQueries({
    queries: lotIds.map((lotId) => ({
      queryKey: lotNoKey(lotId),
      queryFn: () => fetchLotNo(client, lotId),
    })),
  });

  const byId = new Map(lotIds.map((lotId, index) => [lotId, results[index]] as const));

  return (id) => {
    if (id === null || id === undefined) {
      return { kind: 'empty' };
    }

    const result = byId.get(id);

    if (result === undefined) {
      return { kind: 'unknown' };
    }

    if (result.isError) {
      return { kind: 'failed' };
    }

    return result.data === undefined ? { kind: 'loading' } : { kind: 'named', label: result.data };
  };
};
