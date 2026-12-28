import type { ApiClient, components } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import { runRequest } from '../../patterns/request';
import type { CalibrationListQuery } from './filters';
import { toCalibrationView, type CalibrationListResult } from './types';

type Client = ApiClient['client'];
type Calibration = components['schemas']['Calibration'];
type CalibrationCreate = components['schemas']['CalibrationCreate'];

export const calibrationKeys = {
  all: ['gauge-calibration'] as const,
  list: (query: CalibrationListQuery) => ['gauge-calibration', 'list', query] as const,
};

const fetchList = async (
  client: Client,
  query: CalibrationListQuery,
  signal?: AbortSignal,
): Promise<CalibrationListResult> => {
  const data = await runRequest(() =>
    client.GET('/maintenance/calibrations', { params: { query }, signal }),
  );

  return {
    items: data.items.map(toCalibrationView),
    page: data.page ?? { page: query.page ?? 1, size: data.items.length, total: data.items.length },
  };
};

export const useCalibrationList = (
  query: CalibrationListQuery,
): UseQueryResult<CalibrationListResult> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: calibrationKeys.list(query),
    queryFn: ({ signal }) => fetchList(client, query, signal),
  });
};

const KNOWN_FIELDS = [
  'equipmentId',
  'historyTypeCode',
  'performedOn',
  'resultCode',
  'nextDueOn',
] as const;

export const useCalibrationCreate = (
  onSuccess: () => void,
): MasterWriteResult<CalibrationCreate> => {
  const { client } = useApiClient();

  return useMasterWrite<CalibrationCreate, Calibration>({
    request: (body, headers) =>
      client.POST('/maintenance/calibrations', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body,
      }),
    etagPath: null,
    invalidateKeys: [calibrationKeys.all],
    knownFields: KNOWN_FIELDS,
    keyLifetime: 'until-applied',
    onSuccess,
  });
};
