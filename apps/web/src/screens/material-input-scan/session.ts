import type { ApiClient } from '@omf-mes/api-client';
import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';

type Client = ApiClient['client'];

export const workSessionKeys = {
  open: (workOrderId: number) => ['material-input-scan', 'work-session', workOrderId] as const,
};

const fetchOpenSessionId = async (client: Client, workOrderId: number): Promise<number | null> => {
  const data = await runRequest(() =>
    client.GET('/production/work-sessions', {
      params: { query: { workOrderId, open: true } },
    }),
  );

  return data.items.length === 1 ? (data.items[0]?.workSessionId ?? null) : null;
};

export const useOpenWorkSession = (workOrderId: number | null): number | null => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: workSessionKeys.open(workOrderId ?? 0),
    enabled: workOrderId !== null,
    queryFn: () => {
      if (workOrderId === null) {
        throw new Error('작업지시를 모르면 세션을 조회하지 않습니다.');
      }

      return fetchOpenSessionId(client, workOrderId);
    },
  });

  return query.data ?? null;
};
