import type { ApiClient } from '@omf-mes/api-client';
import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import {
  isOpenSession,
  toWorkSessionEventView,
  toWorkSessionView,
  type WorkSessionEventView,
  type WorkSessionView,
} from './types';

type Client = ApiClient['client'];

export const workHoldKeys = {
  all: ['work-hold-register'] as const,
  openSession: (workOrderId: number) =>
    ['work-hold-register', 'open-session', workOrderId] as const,
  events: (workSessionId: number) => ['work-hold-register', 'events', workSessionId] as const,
};

const fetchOpenSession = async (
  client: Client,
  workOrderId: number,
  signal?: AbortSignal,
): Promise<WorkSessionView[]> => {
  const data = await runRequest(() =>
    client.GET('/production/work-sessions', {
      params: { query: { workOrderId, open: true } },
      signal,
    }),
  );

  return data.items.map(toWorkSessionView).filter(isOpenSession);
};

const fetchEvents = async (
  client: Client,
  workSessionId: number,
  signal?: AbortSignal,
): Promise<WorkSessionEventView[]> => {
  const data = await runRequest(() =>
    client.GET('/production/work-sessions/{workSessionId}/events', {
      params: { path: { workSessionId } },
      signal,
    }),
  );

  return data.map(toWorkSessionEventView);
};

export interface OpenSessionResult {
  session: WorkSessionView | null;
  isPending: boolean;
  isFetching: boolean;
  dataUpdatedAt: number;
  isError: boolean;
  error: unknown;
  refetch: () => void;
}

export const useOpenSession = (workOrderId: number | null): OpenSessionResult => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: workHoldKeys.openSession(workOrderId ?? 0),
    enabled: workOrderId !== null,
    queryFn: ({ signal }) => {
      if (workOrderId === null) {
        throw new Error('작업지시를 모르면 세션을 조회하지 않습니다.');
      }

      return fetchOpenSession(client, workOrderId, signal);
    },
  });

  const latest = [...(query.data ?? [])].sort(
    (left, right) => Date.parse(right.startedAt) - Date.parse(left.startedAt),
  )[0];

  return {
    session: latest ?? null,
    isPending: workOrderId !== null && query.isPending,
    isFetching: query.isFetching,
    dataUpdatedAt: query.dataUpdatedAt,
    isError: query.isError,
    error: query.error,
    refetch: () => {
      void query.refetch();
    },
  };
};

export interface SessionEventsResult {
  events: WorkSessionEventView[];
  isPending: boolean;
  isError: boolean;
  error: unknown;
  refetch: () => void;
}

export const useSessionEvents = (workSessionId: number | null): SessionEventsResult => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: workHoldKeys.events(workSessionId ?? 0),
    enabled: workSessionId !== null,
    queryFn: ({ signal }) => {
      if (workSessionId === null) {
        throw new Error('세션을 모르면 이벤트 이력을 조회하지 않습니다.');
      }

      return fetchEvents(client, workSessionId, signal);
    },
  });

  return {
    events: query.data ?? [],
    isPending: workSessionId !== null && query.isPending,
    isError: query.isError,
    error: query.error,
    refetch: () => {
      void query.refetch();
    },
  };
};
