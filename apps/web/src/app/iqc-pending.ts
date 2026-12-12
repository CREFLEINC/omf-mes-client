import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useLocation } from 'react-router';

import { useApiClient } from '../patterns/api-context';
import { useOaAccess, useScopedPlants } from '../patterns/oa-access';
import { INSPECTION_HUB_COUNTS_KEY } from '../patterns/inspection-hub-counts';
import { runRequest } from '../patterns/request';

export const IQC_PATH = '/logistics/iqc-inspection';
export const PQC_PATH = '/quality/pqc-inspections';
export const OQC_PATH = '/shipment/oqc-inspection';

export const IQC_PENDING_INTERVAL_MS = 60_000;

type InspectionTypeCode = 'IQC' | 'PQC' | 'OQC';

const pendingKeyOf = (
  inspectionTypeCode: InspectionTypeCode,
  plantIds: readonly number[] | undefined,
) => [...INSPECTION_HUB_COUNTS_KEY, 'pending', inspectionTypeCode, plantIds ?? null] as const;

export const useInspectionPendingCount = (
  inspectionTypeCode: InspectionTypeCode,
  enabled: boolean,
  plantIds?: readonly number[],
): number | undefined => {
  const { client } = useApiClient();
  const { pathname } = useLocation();
  const query = useQuery({
    queryKey: pendingKeyOf(inspectionTypeCode, plantIds),
    enabled,
    refetchInterval: IQC_PENDING_INTERVAL_MS,
    queryFn: async () => {
      const countOf = async (plantId?: number) =>
        (
          await runRequest(() =>
            client.GET('/quality/inspection-requests', {
              params: {
                query: {
                  inspectionTypeCode,
                  pendingOnly: true,
                  ...(plantId === undefined ? {} : { plantId }),
                  size: 1,
                },
              },
            }),
          )
        ).page.total;
      if (plantIds === undefined) return countOf();
      const totals = await Promise.all(plantIds.map((plantId) => countOf(plantId)));
      return totals.reduce((sum, total) => sum + total, 0);
    },
  });
  const { refetch } = query;

  useEffect(() => {
    if (enabled) void refetch({ cancelRefetch: false });
  }, [enabled, pathname, refetch]);

  return query.isError ? undefined : query.data;
};

export const useIqcPendingCount = (enabled: boolean): number | undefined => {
  const access = useOaAccess();
  const plants = useScopedPlants();
  const partsPlantIds =
    access === 'not-oa' && plants.status === 'ready' && plants.parts.length > 0
      ? plants.parts.map((plant) => plant.plantId)
      : undefined;
  return useInspectionPendingCount('IQC', enabled && access !== 'checking', partsPlantIds);
};
