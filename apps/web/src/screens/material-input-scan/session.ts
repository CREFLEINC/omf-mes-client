import type { ApiClient } from '@omf-mes/api-client';
import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';

type Client = ApiClient['client'];

export const workSessionKeys = {
  open: (workOrderId: number) => ['material-input-scan', 'work-session', workOrderId] as const,
};

export const OPEN_SESSION_REFRESH_MS = 10_000;

export interface OpenSessionState {
  workSessionId: number | null;
  isNotStarted: boolean;
}

const fetchOpenSessions = async (client: Client, workOrderId: number) => {
  const data = await runRequest(() =>
    client.GET('/production/work-sessions', {
      params: { query: { workOrderId, open: true } },
    }),
  );

  return data.items;
};

export const openSessionStateOf = (
  items: readonly { workSessionId: number }[] | undefined,
): OpenSessionState => ({
  workSessionId: items?.length === 1 ? (items[0]?.workSessionId ?? null) : null,
  isNotStarted: items?.length === 0,
});

export const useOpenWorkSession = (workOrderId: number | null): OpenSessionState => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: workSessionKeys.open(workOrderId ?? 0),
    enabled: workOrderId !== null,
    queryFn: () => {
      if (workOrderId === null) {
        throw new Error('작업지시를 모르면 세션을 조회하지 않습니다.');
      }

      return fetchOpenSessions(client, workOrderId);
    },
    refetchInterval: OPEN_SESSION_REFRESH_MS,
  });

  return openSessionStateOf(query.data);
};
