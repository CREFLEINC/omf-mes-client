import type { ApiClient, components } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { requireIfMatch, useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import { runRequest } from '../../patterns/request';
import type { FailureListQuery } from './filters';
import {
  toDetailView,
  toReportView,
  type BreakdownDetailView,
  type BreakdownListResult,
} from './types';

type Client = ApiClient['client'];
type Breakdown = components['schemas']['Breakdown'];
type BreakdownHandlingUpdate = components['schemas']['BreakdownHandlingUpdate'];
type BreakdownComplete = components['schemas']['BreakdownComplete'];

export const failureKeys = {
  all: ['equipment-failure'] as const,
  list: (query: FailureListQuery) => ['equipment-failure', 'list', query] as const,
  detail: (breakdownId: number) => ['equipment-failure', 'detail', breakdownId] as const,
};

export const breakdownDetailPath = (breakdownId: number): string =>
  `/maintenance/breakdowns/${String(breakdownId)}`;

const fetchList = async (
  client: Client,
  query: FailureListQuery,
  signal?: AbortSignal,
): Promise<BreakdownListResult> => {
  const data = await runRequest(() =>
    client.GET('/maintenance/breakdowns', { params: { query }, signal }),
  );

  return {
    items: data.items.map(toReportView),
    page: data.page ?? { page: query.page ?? 1, size: data.items.length, total: data.items.length },
  };
};

export const useFailureList = (query: FailureListQuery): UseQueryResult<BreakdownListResult> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: failureKeys.list(query),
    queryFn: ({ signal }) => fetchList(client, query, signal),
  });
};

export const useFailureDetail = (
  breakdownId: number | null,
): UseQueryResult<BreakdownDetailView> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: failureKeys.detail(breakdownId ?? 0),
    enabled: breakdownId !== null,
    queryFn: ({ signal }) => {
      if (breakdownId === null) {
        throw new Error('고장을 고르기 전에는 상세를 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/maintenance/breakdowns/{breakdownId}', {
          params: { path: { breakdownId } },
          signal,
        }),
      ).then(toDetailView);
    },
  });
};

const KNOWN_FIELDS = ['causeCode', 'handlingNote'] as const;

export const useHandlingUpdate = (
  breakdownId: number | null,
  onSuccess: () => void,
): MasterWriteResult<BreakdownHandlingUpdate> => {
  const { client } = useApiClient();

  return useMasterWrite<BreakdownHandlingUpdate, Breakdown>({
    request: (body, headers) =>
      client.PUT('/maintenance/breakdowns/{breakdownId}', {
        params: {
          path: { breakdownId: breakdownId ?? 0 },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': requireIfMatch(headers),
          },
        },
        body,
      }),
    etagPath: breakdownId === null ? null : breakdownDetailPath(breakdownId),
    invalidateKeys: [failureKeys.all],
    knownFields: KNOWN_FIELDS,
    onSuccess,
  });
};

export const useStartHandling = (
  breakdownId: number | null,
  onSuccess: () => void,
): MasterWriteResult<void> => {
  const { client } = useApiClient();

  return useMasterWrite<void, Breakdown>({
    request: (_variables, headers) =>
      client.POST('/maintenance/breakdowns/{breakdownId}:start-handling', {
        params: {
          path: { breakdownId: breakdownId ?? 0 },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': requireIfMatch(headers),
          },
        },
      }),
    etagPath: breakdownId === null ? null : breakdownDetailPath(breakdownId),
    invalidateKeys: [failureKeys.all],
    knownFields: [],
    onSuccess,
  });
};

export const useComplete = (
  breakdownId: number | null,
  onSuccess: () => void,
): MasterWriteResult<BreakdownComplete> => {
  const { client } = useApiClient();

  return useMasterWrite<BreakdownComplete, Breakdown>({
    request: (body, headers) =>
      client.POST('/maintenance/breakdowns/{breakdownId}:complete', {
        params: {
          path: { breakdownId: breakdownId ?? 0 },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': requireIfMatch(headers),
          },
        },
        body,
      }),
    etagPath: breakdownId === null ? null : breakdownDetailPath(breakdownId),
    invalidateKeys: [failureKeys.all],
    knownFields: KNOWN_FIELDS,
    keyLifetime: 'until-applied',
    onSuccess,
  });
};
