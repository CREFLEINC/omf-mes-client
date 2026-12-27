import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';

const RECENT_SIZE = 20;

const RECENT_SUGGESTIONS = 3;

export const equipmentFailureKeys = {
  openBreakdowns: (equipmentId: number | null) =>
    ['equipment-failure-open-breakdowns', equipmentId] as const,
};

export const useOpenBreakdownCount = (equipmentId: number | null): UseQueryResult<number> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: equipmentFailureKeys.openBreakdowns(equipmentId),
    enabled: equipmentId !== null,
    queryFn: async ({ signal }) => {
      if (equipmentId === null) {
        throw new Error('설비를 고르기 전에는 조회하지 않습니다.');
      }

      const data = await runRequest(() =>
        client.GET('/maintenance/breakdowns', {
          params: { query: { equipmentId, openOnly: true, page: 0, size: 1 } },
          signal,
        }),
      );

      return data.page?.total ?? data.items.length;
    },
  });
};

export const useRecentSymptoms = (equipmentId: number | null): UseQueryResult<string[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['equipment-failure-recent-symptoms', equipmentId] as const,
    enabled: equipmentId !== null,
    queryFn: async ({ signal }) => {
      if (equipmentId === null) {
        throw new Error('설비를 고르기 전에는 조회하지 않습니다.');
      }

      const data = await runRequest(() =>
        client.GET('/maintenance/breakdowns', {
          params: { query: { equipmentId, page: 1, size: RECENT_SIZE } },
          signal,
        }),
      );

      const seen = new Set<string>();

      for (const row of data.items) {
        const symptom = row.symptom.trim();

        if (symptom !== '') {
          seen.add(symptom);
        }
      }

      return [...seen].slice(0, RECENT_SUGGESTIONS);
    },
  });
};
