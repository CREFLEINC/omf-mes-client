import type { ApiClient } from '@omf-mes/api-client';
import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';

type Client = ApiClient['client'];

export const workSessionKeys = {
  open: (workOrderId: number) => ['running-change', 'work-session', workOrderId] as const,
};

export interface OpenWorkSession {
  workSessionId: number | null;
  moldId: number | null;
}

export const NO_OPEN_SESSION: OpenWorkSession = { workSessionId: null, moldId: null };

const fetchOpenSession = async (
  client: Client,
  workOrderId: number,
  signal?: AbortSignal,
): Promise<OpenWorkSession> => {
  const data = await runRequest(() =>
    client.GET('/production/work-sessions', {
      params: { query: { workOrderId, open: true } },
      signal,
    }),
  );

  if (data.items.length !== 1) return NO_OPEN_SESSION;

  const session = data.items[0];
  if (session === undefined) return NO_OPEN_SESSION;

  return {
    workSessionId: session.workSessionId,
    moldId: session.moldId ?? null,
  };
};

export const useOpenWorkSession = (workOrderId: number | null): OpenWorkSession => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: workSessionKeys.open(workOrderId ?? 0),
    enabled: workOrderId !== null,
    queryFn: ({ signal }) => {
      if (workOrderId === null) {
        throw new Error('작업지시를 모르면 세션을 조회하지 않습니다.');
      }

      return fetchOpenSession(client, workOrderId, signal);
    },
  });

  return query.data ?? NO_OPEN_SESSION;
};
