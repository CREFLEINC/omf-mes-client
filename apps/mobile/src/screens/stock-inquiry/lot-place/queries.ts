import type { components } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../../patterns/api-context';
import { runRequest } from '../../../patterns/request';

type Client = ReturnType<typeof useApiClient>['client'];

export type InventoryBalance = components['schemas']['InventoryBalance'];
export type LotHold = components['schemas']['LotHold'];

export const lotPlaceKeys = {
  all: ['lot-place'] as const,
  balances: (lotId: number | null) => ['lot-place', 'balances', lotId] as const,
  holds: (lotId: number | null) => ['lot-place', 'holds', lotId] as const,
};

const fetchBalances = async (
  client: Client,
  lotId: number,
  signal?: AbortSignal,
): Promise<InventoryBalance[]> => {
  const data = await runRequest(() =>
    client.GET('/inventory/balances', {
      params: { query: { lotId, groupBy: 'LOCATION', includeZero: true } },
      signal,
    }),
  );

  return data.items;
};

export const useLotPlaces = (lotId: number | null): UseQueryResult<InventoryBalance[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: lotPlaceKeys.balances(lotId),
    enabled: lotId !== null,
    queryFn: ({ signal }) => {
      if (lotId === null) {
        throw new Error('LOT을 찾기 전에는 잔액을 조회하지 않습니다.');
      }

      return fetchBalances(client, lotId, signal);
    },
  });
};

const fetchHolds = async (
  client: Client,
  lotId: number,
  signal?: AbortSignal,
): Promise<LotHold[]> => {
  const data = await runRequest(() =>
    client.GET('/trace/lots/{lotId}/holds', {
      params: { path: { lotId }, query: { activeOnly: true } },
      signal,
    }),
  );

  return data.items;
};

export const useLotHolds = (lotId: number | null): UseQueryResult<LotHold[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: lotPlaceKeys.holds(lotId),
    enabled: lotId !== null,
    queryFn: ({ signal }) => {
      if (lotId === null) {
        throw new Error('LOT을 찾기 전에는 보류를 조회하지 않습니다.');
      }

      return fetchHolds(client, lotId, signal);
    },
  });
};
