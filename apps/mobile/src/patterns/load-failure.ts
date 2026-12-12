import { isUnauthenticated } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQuery, useQueryClient, type Query, type QueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';

import { useApiClient } from './api-context';
import { useOnlineStatus } from './online-status';
import { currentPlantId } from './plant';
import { ApiRequestError, runRequest, toApiError } from './request';

export type DeviceTokenState = 'alive' | 'dead' | 'unknown';

export const deviceTokenKey = ['device-token-state'] as const;

export const TOKEN_CHECK_PATIENCE_MS = 3_000;

const probeDeviceToken = async (
  client: ReturnType<typeof useApiClient>['client'],
): Promise<DeviceTokenState> => {
  const plantId = currentPlantId();

  if (plantId === null) {
    return 'unknown';
  }

  try {
    await runRequest(() =>
      client.GET('/mdm/workers', { params: { query: { plantId, page: 1, size: 1 } } }),
    );
    return 'alive';
  } catch (error) {
    return isUnauthenticated(toApiError(error)) ? 'dead' : 'unknown';
  }
};

export const useDeviceTokenState = (): { state: DeviceTokenState; recheck: () => void } => {
  const queryClient = useQueryClient();
  const { client } = useApiClient();
  const online = useOnlineStatus();
  const [mountedAt] = useState(() => Date.now());

  const token = useQuery({
    queryKey: deviceTokenKey,
    queryFn: () => probeDeviceToken(client),
    enabled: false,
  });
  const { refetch } = token;

  const recheck = useCallback(() => {
    if (!navigator.onLine) {
      return;
    }

    void queryClient
      .cancelQueries({ queryKey: deviceTokenKey })
      .then(() => refetch())
      .catch(() => undefined);
  }, [queryClient, refetch]);

  useEffect(() => {
    if (online) {
      recheck();
    }
  }, [online, recheck]);

  const answeredHere = token.dataUpdatedAt >= mountedAt;

  return {
    state: online && !token.isFetching && answeredHere ? (token.data ?? 'unknown') : 'unknown',
    recheck,
  };
};

export interface LoadFailureOptions {
  other?: string;
  caution?: string;
}

const isRejectedQuery = (query: Query): boolean =>
  query.queryKey[0] !== deviceTokenKey[0] &&
  query.state.status === 'error' &&
  query.state.error instanceof ApiRequestError &&
  isUnauthenticated(query.state.error.apiError);

const useTokenVerdict = (): {
  tokenState: DeviceTokenState;
  settled: boolean;
  patienceOver: boolean;
} => {
  const queryClient = useQueryClient();
  const { client } = useApiClient();

  const token = useQuery({
    queryKey: deviceTokenKey,
    queryFn: () => probeDeviceToken(client),
    enabled: false,
  });

  useEffect(() => {
    const check = (target: QueryClient) => {
      void target
        .fetchQuery({ queryKey: deviceTokenKey, queryFn: () => probeDeviceToken(client) })
        .catch(() => undefined);
    };

    const cache = queryClient.getQueryCache();

    if (cache.getAll().some(isRejectedQuery)) {
      check(queryClient);
    }

    const unsubscribeQueries = cache.subscribe((event) => {
      if (
        event.type === 'updated' &&
        event.action.type === 'error' &&
        isRejectedQuery(event.query)
      ) {
        check(queryClient);
      }
    });
    const unsubscribeMutations = queryClient.getMutationCache().subscribe((event) => {
      if (
        event.type === 'updated' &&
        event.action.type === 'error' &&
        event.mutation.state.error instanceof ApiRequestError &&
        isUnauthenticated(event.mutation.state.error.apiError)
      ) {
        check(queryClient);
      }
    });

    return () => {
      unsubscribeQueries();
      unsubscribeMutations();
    };
  }, [client, queryClient]);

  const tokenState: DeviceTokenState = token.data ?? 'unknown';
  const checking = token.isFetching;
  const settled = token.data !== undefined && !checking;
  const [patienceOver, setPatienceOver] = useState(false);

  useEffect(() => {
    setPatienceOver(false);

    if (settled) {
      return;
    }

    const timer = setTimeout(() => {
      setPatienceOver(true);
    }, TOKEN_CHECK_PATIENCE_MS);

    return () => {
      clearTimeout(timer);
    };
  }, [settled, checking]);

  return { tokenState, settled, patienceOver };
};

export const useLoadFailure = (): ((
  error: unknown,
  offline: string,
  options?: LoadFailureOptions,
) => string | null) => {
  const { tokenState, settled, patienceOver } = useTokenVerdict();

  return useCallback(
    (error: unknown, offline: string, options: LoadFailureOptions = {}): string | null => {
      if (error instanceof ApiRequestError && error.apiError.kind === 'network') {
        return offline;
      }

      const rejected =
        error instanceof ApiRequestError && isUnauthenticated(error.apiError) ? error : null;

      if (rejected !== null && !settled && !patienceOver) {
        return null;
      }

      if (rejected !== null && tokenState === 'dead') {
        return null;
      }

      const told =
        rejected !== null
          ? tokenState === 'alive'
            ? refusalOf(rejected)
            : messages.httpError.deviceRejected
          : (options.other ?? messages.httpError.loadServer);

      return options.caution === undefined ? told : `${told} ${options.caution}`;
    },
    [tokenState, settled, patienceOver],
  );
};

const LOGIN_REQUIRED_MESSAGE = '로그인이 필요합니다.';

const refusalOf = (error: ApiRequestError): string => {
  const told = error.apiError.kind === 'http' ? error.apiError.message?.trim() : undefined;

  return told === undefined || told === '' || told === LOGIN_REQUIRED_MESSAGE
    ? messages.httpError.deviceNotAllowed
    : told;
};

export const useSaveRefusal = (): ((error: unknown) => string | null) => {
  const { tokenState } = useTokenVerdict();

  return useCallback(
    (error: unknown): string | null =>
      error instanceof ApiRequestError &&
      isUnauthenticated(error.apiError) &&
      tokenState === 'alive'
        ? refusalOf(error)
        : null,
    [tokenState],
  );
};

export const useQueryErrorOf = (key: string): unknown => {
  const cache = useQueryClient().getQueryCache();

  return useSyncExternalStore(
    useCallback((notify: () => void) => cache.subscribe(notify), [cache]),
    () =>
      cache
        .findAll({ predicate: (query) => query.queryKey[0] === key })
        .find((query) => query.state.status === 'error')?.state.error ?? null,
  );
};
