import type { components } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { requireIfMatch, useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import { runRequest } from '../../patterns/request';
import type { Connection, ConnectionReplace } from './types';

export const connectionPath = '/app/zalo-connection';

export const zaloConnectionKeys = {
  connection: ['zalo-connection'] as const,
  events: ['zalo-connection', 'events'] as const,
};

export const useConnection = (): UseQueryResult<Connection> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: zaloConnectionKeys.connection,
    queryFn: ({ signal }) => runRequest(() => client.GET('/app/zalo-connection', { signal })),
  });
};

export const useEventNames = (): UseQueryResult<components['schemas']['NotificationEvent'][]> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: zaloConnectionKeys.events,
    queryFn: async ({ signal }) =>
      (await runRequest(() => client.GET('/app/notification-events', { signal }))).items,
  });
};

export const useReplaceConnection = (
  onSuccess: (data: Connection) => void,
): MasterWriteResult<ConnectionReplace> => {
  const { client } = useApiClient();
  return useMasterWrite({
    request: (body, headers) =>
      client.PUT('/app/zalo-connection', {
        params: {
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': requireIfMatch(headers),
          },
        },
        body,
      }),
    etagPath: connectionPath,
    invalidateKeys: [],
    knownFields: ['appId', 'secretKey', 'refreshToken', 'paramMaxLength'],
    onSuccess,
  });
};
