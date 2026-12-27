import type { components } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import type { InspectionMeasurementResponse } from '../pqc-inspection/measurement-rows';
import { fetchAllPages } from '../../patterns/fetch-all-pages';

export type InspectionResultResponse = components['schemas']['InspectionResult'];

const ROUNDS_PAGE_SIZE = 100;

export const pqcPanelKeys = {
  rounds: (inspectionRequestId: number) => ['pqc-panel', 'rounds', inspectionRequestId] as const,
  measurements: (inspectionResultId: number) =>
    ['pqc-panel', 'measurements', inspectionResultId] as const,
  allMeasurements: ['pqc-panel', 'measurements'] as const,
};

const useRoundsQuery = <T>(
  inspectionRequestId: number,
  select: (rounds: InspectionResultResponse[]) => T,
): UseQueryResult<T> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: pqcPanelKeys.rounds(inspectionRequestId),
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/quality/inspection-results', {
          params: { query: { inspectionRequestId, page: 1, size: ROUNDS_PAGE_SIZE } },
          signal,
        }),
      );
      return [...data.items].sort((a, b) => b.inspectionRound - a.inspectionRound);
    },
    select,
  });
};

const latestOf = (rounds: InspectionResultResponse[]): InspectionResultResponse | null =>
  rounds[0] ?? null;
const allOf = (rounds: InspectionResultResponse[]): InspectionResultResponse[] => rounds;

export const useLatestRound = (
  inspectionRequestId: number,
): UseQueryResult<InspectionResultResponse | null> => useRoundsQuery(inspectionRequestId, latestOf);

export const useRounds = (
  inspectionRequestId: number,
): UseQueryResult<InspectionResultResponse[]> => useRoundsQuery(inspectionRequestId, allOf);

export const useRoundMeasurements = (
  inspectionResultId: number | null,
): UseQueryResult<InspectionMeasurementResponse[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: pqcPanelKeys.measurements(inspectionResultId ?? 0),
    enabled: inspectionResultId !== null,
    queryFn: async ({ signal }) => {
      const data = await fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/quality/inspection-results/{inspectionResultId}/measurements', {
            params: {
              path: { inspectionResultId: inspectionResultId as number },
              query: { page, size },
            },
            signal,
          }),
        ),
      );
      return data.items;
    },
  });
};
