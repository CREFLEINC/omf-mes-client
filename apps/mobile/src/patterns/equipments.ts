import type { components } from '@omf-mes/api-client';
import { readEveryPage } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from './api-context';
import { runRequest } from './request';

type Client = ReturnType<typeof useApiClient>['client'];

export type Equipment = components['schemas']['Equipment'];

export const equipmentKeys = {
  list: () => ['equipments'] as const,
};

const IN_SERVICE = 'IN_SERVICE';

const PAGE_SIZE = 200;

const fetchEquipments = async (client: Client, signal?: AbortSignal): Promise<Equipment[]> => {
  const { rows } = await readEveryPage((page) =>
    runRequest(() =>
      client.GET('/mdm/equipments', {
        params: {
          query: { statusCode: IN_SERVICE, includeInactive: false, page, size: PAGE_SIZE },
        },
        signal,
      }),
    ),
  );

  return rows;
};

export const useEquipments = (): UseQueryResult<Equipment[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: equipmentKeys.list(),
    queryFn: ({ signal }) => fetchEquipments(client, signal),
  });
};
