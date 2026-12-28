import { createIdempotencyKey } from '@omf-mes/api-client';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { popWorkOrderWatchKeys, usePopWorkOrderWatch } from '../../patterns/pop-work-order-watch';
import { runRequest } from '../../patterns/request';
import { toOffsetDateTime } from './post-request';

export interface OpenSessionState {
  workSessionId: number | null;
  isNotStarted: boolean;
  isMoldConfirmed: boolean;
}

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
      queryClient.invalidateQueries({ queryKey: popWorkOrderWatchKeys.watch(input.workOrderId) }),
  });
};

export const useOpenWorkSession = (workOrderId: number | null): OpenSessionState =>
  openSessionStateOf(usePopWorkOrderWatch(workOrderId).data?.openSessions);
