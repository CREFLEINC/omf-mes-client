import type { ApiClient, components, DayBundleLink } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import type { MessageFilterQuery } from './filters';
import type { PeriodQuery } from './period';
import type { IntegrationMessageRow, MessageDetailView, MessageListResult } from './types';

type IntegrationMessageDetailResponse = components['schemas']['IntegrationMessageDetail'];

type Client = ApiClient['client'];

export type MessageListQuery = PeriodQuery &
  MessageFilterQuery & {
    page?: number;
    size?: number;
  };

export const messageKeys = {
  all: ['integration-messages'] as const,
  list: (query: MessageListQuery | null) => ['integration-messages', 'list', query] as const,
  options: (period: PeriodQuery | null) => ['integration-messages', 'options', period] as const,
  detail: (id: number | null) => ['integration-messages', 'detail', id] as const,
};

const fetchMessageList = (
  client: Client,
  query: MessageListQuery,
  signal?: AbortSignal,
): Promise<MessageListResult> =>
  runRequest(() => client.GET('/integration/messages', { params: { query }, signal }));

export const useMessageList = (
  query: MessageListQuery | null,
): UseQueryResult<MessageListResult> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: messageKeys.list(query),
    enabled: query !== null,
    queryFn: ({ signal }) => {
      if (query === null) {
        throw new Error('기간을 정하기 전에는 목록을 조회하지 않습니다.');
      }

      return fetchMessageList(client, query, signal);
    },
  });
};

export interface FilterOptionsResult {
  rows: IntegrationMessageRow[];
  isError: boolean;
}

const EMPTY_ROWS: IntegrationMessageRow[] = [];

export const useFilterOptions = (period: PeriodQuery | null): FilterOptionsResult => {
  const { client } = useApiClient();

  const options = useQuery({
    queryKey: messageKeys.options(period),
    enabled: period !== null,
    queryFn: ({ signal }) => {
      if (period === null) {
        throw new Error('기간을 정하기 전에는 선택지를 조회하지 않습니다.');
      }

      return fetchMessageList(client, period, signal);
    },
  });

  return { rows: options.data?.items ?? EMPTY_ROWS, isError: options.isError };
};

export const toDetailView = (
  data: IntegrationMessageDetailResponse & DayBundleLink,
): MessageDetailView => ({
  integrationMessageId: data.integrationMessageId,
  messageKey: data.messageKey,
  interfaceCode: data.interfaceCode,
  directionCode: data.directionCode,
  targetTypeCode: data.targetTypeCode,
  targetId: data.targetId,
  documentNo: data.documentNo ?? null,
  statusCode: data.statusCode,
  retryCount: data.retryCount,
  lastErrorMessage: data.lastErrorMessage ?? null,
  createdAt: data.createdAt,
  availableAt: data.availableAt,
  sentAt: data.sentAt ?? null,
  completedAt: data.completedAt ?? null,
  lockedAt: data.lockedAt ?? null,
  lockedBy: data.lockedBy ?? null,
  ...(data.sendDate === undefined ? {} : { sendDate: data.sendDate }),
  ...(data.dayMessageIds === undefined ? {} : { dayMessageIds: data.dayMessageIds }),
});

export const useMessageDetail = (id: number | null): UseQueryResult<MessageDetailView> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: messageKeys.detail(id),
    enabled: id !== null,
    queryFn: async ({ signal }) => {
      if (id === null) {
        throw new Error('메시지를 고르기 전에는 상세를 조회하지 않습니다.');
      }

      const data = await runRequest(() =>
        client.GET('/integration/messages/{integrationMessageId}', {
          params: { path: { integrationMessageId: id } },
          signal,
        }),
      );

      return toDetailView(data);
    },
  });
};
