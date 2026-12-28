import {
  isUnauthenticated as isApiUnauthenticated,
  type components,
  type SessionWorker,
} from '@omf-mes/api-client';
import { hashKey, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import { useApiClient } from '../api-context';
import { runRequest, toApiError } from '../request';

export type Session = components['schemas']['Session'] & {
  worker?: SessionWorker | null;
};

export type SessionStatus = 'restoring' | 'authenticated' | 'anonymous' | 'unknown';

export interface SessionValue {
  status: SessionStatus;
  session: Session | null;
  signIn: (session: Session) => void;
  signOut: () => void;
  endedBySignOut: boolean;
  previousUserId: number | null;
  retryRestore: () => void;
}

const SESSION_STALE_MS = 5 * 60 * 1000;

export const sessionKeys = {
  current: ['app', 'session', 'current'] as const,
};

const SESSION_QUERY_HASH = hashKey(sessionKeys.current);

export const forgetOtherQueries = (queryClient: QueryClient): void => {
  queryClient.removeQueries({
    predicate: (query) => query.queryHash !== SESSION_QUERY_HASH,
  });
};

const isUnauthenticated = (cause: unknown): boolean => isApiUnauthenticated(toApiError(cause));

const useSignOutOnUnauthenticated = (queryClient: QueryClient): void => {
  useEffect(() => {
    const markAnonymous = (): void => {
      queryClient.setQueryData<Session | null>(sessionKeys.current, null);
    };

    const unsubscribeQueries = queryClient.getQueryCache().subscribe((event) => {
      if (event.type !== 'updated' || event.action.type !== 'error') return;
      if (event.query.queryHash === SESSION_QUERY_HASH) return;
      if (!isUnauthenticated(event.action.error)) return;

      markAnonymous();
    });

    const unsubscribeMutations = queryClient.getMutationCache().subscribe((event) => {
      if (event.type !== 'updated' || event.action.type !== 'error') return;
      if (!isUnauthenticated(event.action.error)) return;

      markAnonymous();
    });

    return () => {
      unsubscribeQueries();
      unsubscribeMutations();
    };
  }, [queryClient]);
};

const SessionContext = createContext<SessionValue | null>(null);

export interface SessionProviderProps {
  children: ReactNode;
}

export const SessionProvider = ({ children }: SessionProviderProps) => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: sessionKeys.current,
    staleTime: SESSION_STALE_MS,
    queryFn: async ({ signal }): Promise<Session | null> => {
      try {
        return await runRequest(() => client.GET('/app/sessions/current', { signal }));
      } catch (cause) {
        if (isUnauthenticated(cause)) return null;

        throw cause;
      }
    },
  });

  useSignOutOnUnauthenticated(queryClient);

  const [endedBySignOut, setEndedBySignOut] = useState(false);

  const [previousUserId, setPreviousUserId] = useState<number | null>(null);
  const currentUserId = query.data?.userId ?? null;

  if (currentUserId !== null && currentUserId !== previousUserId) {
    setPreviousUserId(currentUserId);
  }

  const signIn = useCallback(
    (next: Session): void => {
      setEndedBySignOut(false);

      if (previousUserId !== null && previousUserId !== next.userId) {
        forgetOtherQueries(queryClient);
      }

      queryClient.setQueryData<Session | null>(sessionKeys.current, next);
    },
    [queryClient, previousUserId],
  );

  const signOut = useCallback((): void => {
    setEndedBySignOut(true);
    queryClient.setQueryData<Session | null>(sessionKeys.current, null);
  }, [queryClient]);

  const retryRestore = useCallback((): void => {
    void queryClient.refetchQueries({ queryKey: sessionKeys.current });
  }, [queryClient]);

  const status = readStatus(query.isPending, query.isError, query.data);

  const value = useMemo<SessionValue>(
    () => ({
      status,
      session: status === 'authenticated' && query.data !== undefined ? query.data : null,
      signIn,
      signOut,
      endedBySignOut: status === 'anonymous' && endedBySignOut,
      previousUserId,
      retryRestore,
    }),
    [status, query.data, signIn, signOut, endedBySignOut, previousUserId, retryRestore],
  );

  return <SessionContext value={value}>{children}</SessionContext>;
};

const readStatus = (
  isPending: boolean,
  isError: boolean,
  data: Session | null | undefined,
): SessionStatus => {
  if (isPending) return 'restoring';
  if (isError && (data === null || data === undefined)) return 'unknown';

  return data === null || data === undefined ? 'anonymous' : 'authenticated';
};

export const useSession = (): SessionValue => {
  const value = use(SessionContext);

  if (value === null) {
    throw new Error('useSession은 SessionProvider 안에서만 쓸 수 있습니다.');
  }

  return value;
};
