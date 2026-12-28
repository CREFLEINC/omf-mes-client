import type { ApiClient, components, paths } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import { runRequest } from '../../patterns/request';
import { toResultView, type ResultListResult } from './types';

type Client = ApiClient['client'];
type MaintenanceResult = components['schemas']['MaintenanceResult'];
type MaintenanceResultCreate = components['schemas']['MaintenanceResultCreate'];

type ResultQueryParams = NonNullable<paths['/maintenance/results']['get']['parameters']['query']>;

export interface ResultListQuery {
  maintenanceOrderId?: number;
  targetTypeCode?: ResultQueryParams['targetTypeCode'];
  targetId?: number;
  startedFrom?: string;
  startedTo?: string;
  page?: number;
  size?: number;
}

export const resultKeys = {
  all: ['maintenance-result'] as const,
  list: (query: ResultListQuery) => ['maintenance-result', 'list', query] as const,
};

const fetchList = async (
  client: Client,
  query: ResultListQuery,
  signal?: AbortSignal,
): Promise<ResultListResult> => {
  const data = await runRequest(() =>
    client.GET('/maintenance/results', { params: { query }, signal }),
  );

  return {
    items: data.items.map(toResultView),
    page: data.page ?? { page: query.page ?? 1, size: data.items.length, total: data.items.length },
  };
};

export const useResultList = (query: ResultListQuery): UseQueryResult<ResultListResult> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: resultKeys.list(query),
    queryFn: ({ signal }) => fetchList(client, query, signal),
  });
};

const KNOWN_FIELDS = [
  'targetId',
  'startedAt',
  'finishedAt',
  'resultNote',
  'performedByUserId',
  'outsourceVendorName',
] as const;

export const useResultCreate = (
  onSuccess: () => void,
): MasterWriteResult<MaintenanceResultCreate> => {
  const { client } = useApiClient();

  return useMasterWrite<MaintenanceResultCreate, MaintenanceResult>({
    request: (body, headers) =>
      client.POST('/maintenance/results', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body,
      }),
    etagPath: null,
    invalidateKeys: [resultKeys.all],
    knownFields: KNOWN_FIELDS,
    keyLifetime: 'until-applied',
    onSuccess,
  });
};
