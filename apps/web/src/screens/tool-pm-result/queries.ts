import type { ApiClient, components } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { requireIfMatch, useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import { runRequest } from '../../patterns/request';
import { toToolResultView, type ToolResultListResult } from './types';

type Client = ApiClient['client'];
type Mold = components['schemas']['Mold'];
type MaintenanceResult = components['schemas']['MaintenanceResult'];
type MaintenanceResultCreate = components['schemas']['MaintenanceResultCreate'];

export const toolResultKeys = {
  all: ['tool-pm-result'] as const,
  results: (moldId: number | null, page: number, size: number = PAGE_SIZE) =>
    ['tool-pm-result', 'results', moldId ?? 0, page, size] as const,
  tool: (moldId: number | null) => ['tool-pm-result', 'tool', moldId ?? 0] as const,
};

export const moldDetailPath = (moldId: number): string => `/mdm/molds/${String(moldId)}`;

export const useToolDetail = (moldId: number | null): UseQueryResult<Mold> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: toolResultKeys.tool(moldId),
    enabled: moldId !== null,
    queryFn: ({ signal }) => {
      if (moldId === null) {
        throw new Error('툴을 고르기 전에는 상세를 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/mdm/molds/{moldId}', { params: { path: { moldId } }, signal }),
      ).then((data) => data.mold);
    },
  });
};

export const PAGE_SIZE = 100;

export const useToolResults = (
  moldId: number | null,
  page: number,
  size: number = PAGE_SIZE,
): UseQueryResult<ToolResultListResult> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: toolResultKeys.results(moldId, page, size),
    enabled: moldId !== null,
    queryFn: ({ signal }) => {
      if (moldId === null) {
        throw new Error('툴을 고르기 전에는 실적을 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/maintenance/results', {
          params: {
            query: { targetTypeCode: 'MOLD', targetId: moldId, page, size },
          },
          signal,
        }),
      ).then((data) => ({
        items: data.items.map(toToolResultView),
        page: data.page ?? { page, size, total: data.items.length },
      }));
    },
  });
};

const KNOWN_FIELDS = [
  'targetId',
  'startedAt',
  'finishedAt',
  'resultNote',
  'performedByUserId',
  'outsourceVendorName',
  'shotCountAfterReset',
] as const;

export const useToolResultCreate = (
  moldId: number | null,
  onSuccess: () => void,
): MasterWriteResult<MaintenanceResultCreate> => {
  const { client } = useApiClient();

  return useMasterWrite<MaintenanceResultCreate, MaintenanceResult>({
    request: (body, headers) =>
      client.POST('/maintenance/results', {
        params: {
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': requireIfMatch(headers),
          },
        },
        body,
      }),
    etagPath: moldId === null ? null : moldDetailPath(moldId),
    invalidateKeys: [toolResultKeys.all],
    knownFields: KNOWN_FIELDS,
    keyLifetime: 'until-applied',
    onSuccess,
  });
};
