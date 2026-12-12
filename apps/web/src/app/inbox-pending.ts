import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useLocation } from 'react-router';

import { useApiClient } from '../patterns/api-context';
import { runRequest } from '../patterns/request';
import { inboxKeys, PENDING_COUNT_SIZE } from '../screens/approval-inbox/queries';
import { notificationKeys } from '../screens/notification-center/queries';

export const APPROVAL_INBOX_PATH = '/approval/inbox';
export const NOTIFICATION_CENTER_PATH = '/notification/center';

const INBOX_PENDING_INTERVAL_MS = 60_000;

const REQUESTED_PENDING_QUERY = { requestedByMe: true, statusCode: 'PENDING', size: 1 } as const;

export const useApprovalPendingCount = (enabled: boolean): number | undefined => {
  const { client } = useApiClient();
  const { pathname } = useLocation();
  const myTurn = useQuery({
    queryKey: inboxKeys.pendingCount(),
    enabled,
    refetchInterval: INBOX_PENDING_INTERVAL_MS,
    queryFn: () =>
      runRequest(() =>
        client.GET('/app/approval-requests', {
          params: { query: { myTurnOnly: true, size: PENDING_COUNT_SIZE } },
        }),
      ),
  });
  const requested = useQuery({
    queryKey: inboxKeys.list(REQUESTED_PENDING_QUERY),
    enabled,
    refetchInterval: INBOX_PENDING_INTERVAL_MS,
    queryFn: () =>
      runRequest(() =>
        client.GET('/app/approval-requests', { params: { query: REQUESTED_PENDING_QUERY } }),
      ),
  });
  const refetchMyTurn = myTurn.refetch;
  const refetchRequested = requested.refetch;

  useEffect(() => {
    if (!enabled) return;
    void refetchMyTurn({ cancelRefetch: false });
    void refetchRequested({ cancelRefetch: false });
  }, [enabled, pathname, refetchMyTurn, refetchRequested]);

  const myTurnTotal = myTurn.data?.page.total;
  const requestedTotal = requested.data?.page.total;
  if (!enabled || (myTurnTotal === undefined && requestedTotal === undefined)) return undefined;

  return (myTurnTotal ?? 0) + (requestedTotal ?? 0);
};

export const useNotificationUnreadCount = (enabled: boolean): number | undefined => {
  const { client } = useApiClient();
  const { pathname } = useLocation();
  const query = useQuery({
    queryKey: notificationKeys.unreadCount,
    enabled,
    refetchInterval: INBOX_PENDING_INTERVAL_MS,
    queryFn: async () =>
      (await runRequest(() => client.GET('/app/notifications/unread-count'))).unreadCount,
  });
  const { refetch } = query;

  useEffect(() => {
    if (enabled) void refetch({ cancelRefetch: false });
  }, [enabled, pathname, refetch]);

  return enabled ? query.data : undefined;
};
