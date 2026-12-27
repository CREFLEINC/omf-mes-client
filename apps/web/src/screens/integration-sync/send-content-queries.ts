import type { DaySourceList, MoveReceiptList, SendContent } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';

export const sendContentKeys = {
  detail: (id: number | null) => ['integration-messages', 'send-content', id] as const,
  moveReceipts: (id: number) => ['integration-messages', 'move-receipts', id] as const,
  daySources: (id: number) => ['integration-messages', 'day-sources', id] as const,
};

export const useSendContent = (
  integrationMessageId: number | null,
): UseQueryResult<SendContent> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: sendContentKeys.detail(integrationMessageId),
    enabled: integrationMessageId !== null,
    queryFn: ({ signal }) => {
      if (integrationMessageId === null) {
        throw new Error('송신 건을 고르기 전에는 보내는 내용을 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/integration/messages/{integrationMessageId}/send-content', {
          params: { path: { integrationMessageId } },
          signal,
        }),
      );
    },
  });
};

export const useMoveReceipts = (
  integrationMessageId: number,
  enabled: boolean,
): UseQueryResult<MoveReceiptList> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: sendContentKeys.moveReceipts(integrationMessageId),
    enabled,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/integration/messages/{integrationMessageId}/move-receipts', {
          params: { path: { integrationMessageId } },
          signal,
        }),
      ),
  });
};

export const useDaySources = (integrationMessageId: number): UseQueryResult<DaySourceList> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: sendContentKeys.daySources(integrationMessageId),
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/integration/messages/{integrationMessageId}/day-sources', {
          params: { path: { integrationMessageId } },
          signal,
        }),
      ),
  });
};
