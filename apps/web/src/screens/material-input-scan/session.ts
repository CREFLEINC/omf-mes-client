import { createIdempotencyKey, type ApiClient } from '@omf-mes/api-client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import { toOffsetDateTime } from './post-request';

type Client = ApiClient['client'];

export const workSessionKeys = {
  open: (workOrderId: number) => ['material-input-scan', 'work-session', workOrderId] as const,
};

export const OPEN_SESSION_REFRESH_MS = 10_000;

export interface OpenSessionState {
  workSessionId: number | null;
  isNotStarted: boolean;
  isMoldConfirmed: boolean;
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
  items: readonly { workSessionId: number; moldConfirmedAt?: string }[] | undefined,
): OpenSessionState => ({
  workSessionId: items?.length === 1 ? (items[0]?.workSessionId ?? null) : null,
  isNotStarted: items?.length === 0,
  isMoldConfirmed: items?.some((item) => item.moldConfirmedAt !== undefined) === true,
});

export interface MoldConfirmInput {
  workOrderId: number;
  workSessionId: number;
  moldId: number;
  workerNo: string;
}

export const useConfirmSessionMold = () => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: MoldConfirmInput) =>
      runRequest(() =>
        client.POST('/production/work-sessions/{workSessionId}:confirm-mold', {
          params: {
            path: { workSessionId: input.workSessionId },
            header: { 'Idempotency-Key': createIdempotencyKey(), 'X-Worker-No': input.workerNo },
          },
          body: { moldId: input.moldId, occurredAt: toOffsetDateTime(new Date()) },
        }),
      ),
    onSuccess: (_session, input) =>
      queryClient.invalidateQueries({ queryKey: workSessionKeys.open(input.workOrderId) }),
  });
};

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
