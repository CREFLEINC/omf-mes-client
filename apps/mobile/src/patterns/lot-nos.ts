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

/**
 * LOT 번호를 상태와 함께 푼다.
 *
 * 받은 것만 담은 지도로 돌려주면 못 받은 번호와 아직 받는 중인 번호가 똑같이 빠진다. 부르는
 * 쪽이 그 자리에 대리키를 끼우면 **사람이 읽을 수 없는 숫자가 LOT 번호인 척한다** - 라벨에
 * 찍힌 34자리와 견줄 수 없는데 견줄 것처럼 보인다.
 */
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
