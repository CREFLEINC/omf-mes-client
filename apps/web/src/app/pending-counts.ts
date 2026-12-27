import type { PendingCounts } from '@omf-mes/api-client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useLocation } from 'react-router';

import { useApiClient } from '../patterns/api-context';
import { useMasterDataPlant } from '../patterns/master-data-plant';
import { useOaAccess, useScopedPlants } from '../patterns/oa-access';
import { PENDING_COUNTS_KEY } from '../patterns/pending-counts-key';
import { runRequest } from '../patterns/request';
import { usePlants, workRecordPlantIdOf } from '../screens/inbound-work-record/queries';

export const APPROVAL_INBOX_PATH = '/approval/inbox';
export const NOTIFICATION_CENTER_PATH = '/notification/center';
export const INBOUND_WORK_RECORD_PATH = '/logistics/inbound-work-record';
export const IQC_PATH = '/logistics/iqc-inspection';
export const PQC_PATH = '/quality/pqc-inspections';
export const OQC_PATH = '/shipment/oqc-inspection';

const BADGE_PATHS = [
  APPROVAL_INBOX_PATH,
  NOTIFICATION_CENTER_PATH,
  INBOUND_WORK_RECORD_PATH,
  IQC_PATH,
  PQC_PATH,
  OQC_PATH,
];

export const PENDING_COUNTS_INTERVAL_MS = 60_000;
export const PENDING_COUNTS_FRESH_MS = 30_000;
/** 저장 여러 건이 잇달아 끝나도 배지는 한 번만 다시 센다. */
export const PENDING_COUNTS_AFTER_SAVE_MS = 300;

const usePendingCountsRefresh = (): void => {
  const queryClient = useQueryClient();
  const { pathname } = useLocation();

  useEffect(() => {
    void queryClient.refetchQueries(
      { queryKey: PENDING_COUNTS_KEY, type: 'active', stale: true },
      { cancelRefetch: false },
    );
  }, [queryClient, pathname]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = queryClient.getMutationCache().subscribe((event) => {
      if (event.type !== 'updated' || event.action.type !== 'success') return;
      clearTimeout(timer);
      timer = setTimeout(() => {
        void queryClient.invalidateQueries({ queryKey: PENDING_COUNTS_KEY });
      }, PENDING_COUNTS_AFTER_SAVE_MS);
    });

    return () => {
      clearTimeout(timer);
      unsubscribe();
    };
  }, [queryClient]);
};

/** 메뉴 배지에 쓰는 대기 건수 전부. 요청은 하나다. */
export const usePendingCounts = (allows: (path: string) => boolean): Partial<PendingCounts> => {
  const { client } = useApiClient();
  const oaAccess = useOaAccess();
  const scoped = useScopedPlants();
  const iqcPlantIds =
    oaAccess === 'not-oa' && scoped.status === 'ready' && scoped.parts.length > 0
      ? scoped.parts.map((plant) => plant.plantId)
      : undefined;

  const countsFinalize = allows(INBOUND_WORK_RECORD_PATH);
  const scopedPlant = useMasterDataPlant();
  const needsPlants = countsFinalize && !scopedPlant.isChecking && scopedPlant.plantId === '';
  const plants = usePlants(needsPlants);
  const finalizePlantId = countsFinalize ? workRecordPlantIdOf(scopedPlant, plants.data) : null;

  const isChoosingPlant =
    oaAccess === 'checking' ||
    (countsFinalize && scopedPlant.isChecking) ||
    (needsPlants && plants.isPending);

  const query = useQuery({
    queryKey: [...PENDING_COUNTS_KEY, iqcPlantIds ?? null, finalizePlantId],
    enabled: !isChoosingPlant && BADGE_PATHS.some(allows),
    staleTime: PENDING_COUNTS_FRESH_MS,
    refetchInterval: PENDING_COUNTS_INTERVAL_MS,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/app/pending-counts', {
          params: {
            query: {
              ...(iqcPlantIds === undefined ? {} : { iqcPlantIds }),
              ...(finalizePlantId === null ? {} : { inboundFinalizePlantId: finalizePlantId }),
            },
          },
          signal,
        }),
      ),
  });
  usePendingCountsRefresh();

  return query.isError ? {} : (query.data ?? {});
};
