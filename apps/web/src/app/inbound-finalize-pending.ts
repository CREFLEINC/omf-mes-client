import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useLocation } from 'react-router';

import { useApiClient } from '../patterns/api-context';
import { useMasterDataPlant } from '../patterns/master-data-plant';
import { runRequest } from '../patterns/request';
import {
  usePlants,
  viewQuery,
  workRecordKeys,
  workRecordPlantIdOf,
} from '../screens/inbound-work-record/queries';

export const INBOUND_WORK_RECORD_PATH = '/logistics/inbound-work-record';

export const INBOUND_FINALIZE_PENDING_INTERVAL_MS = 60_000;

export const useInboundFinalizePendingCount = (enabled: boolean): number | undefined => {
  const { client } = useApiClient();
  const { pathname } = useLocation();
  const scopedPlant = useMasterDataPlant();
  const plants = usePlants(enabled && !scopedPlant.isChecking && scopedPlant.plantId === '');
  const plantId = workRecordPlantIdOf(scopedPlant, plants.data);
  const query = useQuery({
    queryKey: workRecordKeys.finalizePending(plantId ?? 0),
    enabled: enabled && plantId !== null,
    refetchInterval: INBOUND_FINALIZE_PENDING_INTERVAL_MS,
    queryFn: async () =>
      (
        await runRequest(() =>
          client.GET('/logistics/inbound-lots', {
            params: { query: { plantId: plantId ?? 0, ...viewQuery('ready'), size: 1 } },
          }),
        )
      ).page.total,
  });
  const { refetch } = query;
  const active = enabled && plantId !== null;

  useEffect(() => {
    if (active) void refetch({ cancelRefetch: false });
  }, [active, pathname, refetch]);

  return query.isError ? undefined : query.data;
};
