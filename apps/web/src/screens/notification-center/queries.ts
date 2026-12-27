import type { ApiClient, ApiError } from '@omf-mes/api-client';
import { createIdempotencyKey } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { runRequest, toApiError } from '../../patterns/request';
import type { NotificationFilterQuery } from './filters';
import type { PeriodQuery } from './period';
import { toNotificationView, type NotificationListResult } from './types';

type Client = ApiClient['client'];

export type NotificationListQuery = PeriodQuery &
  NotificationFilterQuery & {
    page?: number;
    size?: number;
  };

export const notificationKeys = {
  all: ['notifications'] as const,
  list: (query: NotificationListQuery | null) => ['notifications', 'list', query] as const,
  unreadCount: ['notifications', 'unread-count'] as const,
};

const fetchNotifications = async (
  client: Client,
  query: NotificationListQuery,
  signal?: AbortSignal,
): Promise<NotificationListResult> => {
  const data = await runRequest(() =>
    client.GET('/app/notifications', { params: { query }, signal }),
  );

  return { items: data.items.map(toNotificationView), page: data.page };
};

export const useNotificationList = (
  query: NotificationListQuery | null,
): UseQueryResult<NotificationListResult> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: notificationKeys.list(query),
    enabled: query !== null,
    queryFn: ({ signal }) => {
      if (query === null) {
        throw new Error('보낼 수 없는 기간에서는 알림 목록을 조회하지 않습니다.');
      }

      return fetchNotifications(client, query, signal);
    },
  });
};

export const useUnreadCount = (): UseQueryResult<number> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: notificationKeys.unreadCount,
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/app/notifications/unread-count', { signal }),
      );

      return data.unreadCount;
    },
  });
};

export interface WriteFailure {
  kind: 'request' | 'feedback';
  error: ApiError;
  cause?: unknown;
}

export interface MarkReadFailure extends WriteFailure {
  notificationId: number;
}

export interface MarkReadMutation {
  markRead: (notificationId: number) => void;
  pendingIds: ReadonlySet<number>;
  failure: MarkReadFailure | null;
  resetIfIdle: () => void;
}

const EMPTY_PENDING_IDS: ReadonlySet<number> = new Set<number>();

const withPending = (current: ReadonlySet<number>, notificationId: number): ReadonlySet<number> => {
  const next = new Set(current);
  next.add(notificationId);

  return next;
};

const withoutPending = (
  current: ReadonlySet<number>,
  notificationId: number,
): ReadonlySet<number> => {
  const next = new Set(current);
  next.delete(notificationId);

  return next;
};

const feedbackError = (): ApiError => ({
  kind: 'validation',
  errors: [
    {
      scope: 'screen',
      code: 'READ_FEEDBACK_FAILED',
      message: messages.notificationCenter.writeError.feedbackDescription,
    },
  ],
});

export interface MarkReadOptions {
  onSuccess: (notificationId: number) => void;
}

interface MarkReadAttempt {
  notificationId: number;
  idempotencyKey: string;
}

export const useMarkRead = (options: MarkReadOptions): MarkReadMutation => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const [failure, setFailure] = useState<MarkReadFailure | null>(null);
  const [pendingIds, setPendingIds] = useState<ReadonlySet<number>>(EMPTY_PENDING_IDS);

  const mutation = useMutation({
    mutationFn: async (attempt: MarkReadAttempt): Promise<void> => {
      await runRequest<void>(() =>
        client.POST('/app/notifications/{notificationId}:read', {
          params: {
            header: { 'Idempotency-Key': attempt.idempotencyKey },
            path: { notificationId: attempt.notificationId },
          },
        }),
      );
    },
  });

  const { mutateAsync, reset } = mutation;

  const pendingIdsRef = useRef(pendingIds);
  pendingIdsRef.current = pendingIds;

  const markRead = (notificationId: number): void => {
    if (pendingIdsRef.current.has(notificationId)) return;

    setFailure((current) => (current?.notificationId === notificationId ? null : current));
    setPendingIds((current) => withPending(current, notificationId));

    mutateAsync({ notificationId, idempotencyKey: createIdempotencyKey() })
      .then(() => {
        void queryClient.invalidateQueries({ queryKey: notificationKeys.unreadCount });
        for (const query of queryClient
          .getQueryCache()
          .findAll({ queryKey: [...notificationKeys.all, 'list'] })) {
          const cached = query.state.data as NotificationListResult | undefined;
          if (cached === undefined) continue;
          queryClient.setQueryData<NotificationListResult>(
            query.queryKey,
            {
              ...cached,
              items: cached.items.map((item) =>
                item.notificationId === notificationId ? { ...item, read: true } : item,
              ),
            },
            { updatedAt: query.state.dataUpdatedAt },
          );
        }
        try {
          options.onSuccess(notificationId);
        } catch (cause) {
          setFailure({ notificationId, error: feedbackError(), kind: 'feedback', cause });
        }
      })
      .catch((cause: unknown) => {
        setFailure({ notificationId, error: toApiError(cause), kind: 'request' });
      })
      .finally(() => {
        setPendingIds((current) => withoutPending(current, notificationId));
      });
  };

  const resetIfIdle = useCallback((): void => {
    setFailure(null);

    if (pendingIdsRef.current.size > 0) return;

    reset();
  }, [reset]);

  return {
    markRead,
    pendingIds,
    failure,
    resetIfIdle,
  };
};

export interface MarkAllReadMutation {
  markAllRead: () => void;
  isSubmitting: boolean;
  failure: WriteFailure | null;
  resetIfIdle: () => void;
}

export interface MarkAllReadOptions {
  onSuccess: (readCount: number) => void;
}

export const useMarkAllRead = (options: MarkAllReadOptions): MarkAllReadMutation => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const [failure, setFailure] = useState<WriteFailure | null>(null);

  const mutation = useMutation({
    mutationFn: (idempotencyKey: string): Promise<{ readCount: number }> =>
      runRequest(() =>
        client.POST('/app/notifications:read-all', {
          params: { header: { 'Idempotency-Key': idempotencyKey } },
        }),
      ),
  });

  const markAllRead = (): void => {
    if (mutation.isPending) return;

    setFailure(null);

    mutation.mutate(createIdempotencyKey(), {
      onSuccess: (data) => {
        void queryClient.invalidateQueries({ queryKey: notificationKeys.all });

        try {
          options.onSuccess(data.readCount);
        } catch (cause) {
          setFailure({ kind: 'feedback', error: feedbackError(), cause });
        }
      },
      onError: (cause) => {
        setFailure({ kind: 'request', error: toApiError(cause) });
      },
    });
  };

  const { reset } = mutation;
  const isPendingRef = useRef(mutation.isPending);
  isPendingRef.current = mutation.isPending;

  const resetIfIdle = useCallback((): void => {
    setFailure(null);

    if (isPendingRef.current) return;

    reset();
  }, [reset]);

  return {
    markAllRead,
    isSubmitting: mutation.isPending,
    failure,
    resetIfIdle,
  };
};
