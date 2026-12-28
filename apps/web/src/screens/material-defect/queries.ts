import type { components } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import { runRequest } from '../../patterns/request';
import type { DefectCode } from './defect-code';
import { fetchAllPages } from '../../patterns/fetch-all-pages';

type AffectedProductionLots = components['schemas']['AffectedProductionLots'];
type DefectRecordCreate = components['schemas']['DefectRecordCreate'];

export const MATERIAL_SOURCE = 'MATERIAL';

const ALL_KEY = ['material-defect'] as const;

export const materialDefectKeys = {
  all: ALL_KEY,
  defectCodes: [...ALL_KEY, 'defect-codes'] as const,
  affected: (lotId: number) => [...ALL_KEY, 'affected', lotId] as const,
};

export const useDefectCodes = (enabled = true): UseQueryResult<DefectCode[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: materialDefectKeys.defectCodes,
    enabled,
    queryFn: ({ signal }) =>
      fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/quality/defect-codes', {
            params: { query: { page, size } },
            signal,
          }),
        ),
      ).then((response) => response.items),
  });
};

export const useAffectedProductionLots = (
  lotId: number | null,
): UseQueryResult<AffectedProductionLots> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: materialDefectKeys.affected(lotId ?? 0),
    enabled: lotId !== null,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/trace/lots/{lotId}/affected-production-lots', {
          params: { path: { lotId: lotId as number } },
          signal,
        }),
      ),
  });
};

export type MaterialDefectInput = Pick<
  DefectRecordCreate,
  'lotId' | 'defectCodeId' | 'defectQty' | 'uomId' | 'detectedAt' | 'defectDescription'
>;

export const useRecordMaterialDefect = (
  onRecorded: () => void,
  workerNo?: string,
): MasterWriteResult<MaterialDefectInput> => {
  const { client } = useApiClient();

  return useMasterWrite<MaterialDefectInput, unknown>({
    request: (input, headers) =>
      client.POST('/quality/defect-records', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        ...(workerNo === undefined ? {} : { headers: { 'X-Worker-No': workerNo } }),
        body: { ...input, sourceCode: MATERIAL_SOURCE },
      }),
    etagPath: null,
    invalidateKeys: [],
    knownFields: ['defectCodeId', 'defectQty', 'lotId', 'uomId'],
    keyLifetime: 'until-applied',
    onSuccess: onRecorded,
  });
};
