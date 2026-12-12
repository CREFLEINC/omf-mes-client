import type {
  MaterialLotBatchCreate,
  MaterialLotBatchCreated,
  MaterialLotDivided,
  MaterialLotRevise,
  MaterialLotTabRow,
  MaterialLotVoidResult,
} from '@omf-mes/api-client';

import { useApiClient } from '../../patterns/api-context';
import { useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import { materialLotKeys } from '../../patterns/material-lot-precreate';
import { materialLotIssueKeys } from './queries';

export const useIssueBatch = (
  onSuccess: (created: MaterialLotBatchCreated) => void,
): MasterWriteResult<MaterialLotBatchCreate> => {
  const { client } = useApiClient();
  return useMasterWrite({
    request: (body, headers) =>
      client.POST('/logistics/material-lot-batches', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body,
      }),
    etagPath: null,
    invalidateKeys: [materialLotIssueKeys.all, materialLotKeys.all],
    knownFields: [],
    keyLifetime: 'until-applied',
    onSuccess,
  });
};

export const useVoidLots = (
  onSuccess: (result: MaterialLotVoidResult) => void,
): MasterWriteResult<number[]> => {
  const { client } = useApiClient();
  return useMasterWrite({
    request: (lotIds, headers) =>
      client.POST('/trace/lots:void', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body: { lotIds },
      }),
    etagPath: null,
    invalidateKeys: [materialLotIssueKeys.all, materialLotKeys.all],
    knownFields: [],
    onSuccess,
  });
};

export const useReviseLot = (
  onSuccess: (revised: MaterialLotTabRow) => void,
): MasterWriteResult<{ lotId: number; body: MaterialLotRevise }> => {
  const { client } = useApiClient();
  return useMasterWrite({
    request: ({ lotId, body }, headers) =>
      client.POST('/logistics/material-lots/{lotId}:revise', {
        params: { path: { lotId }, header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body,
      }),
    etagPath: null,
    invalidateKeys: [materialLotIssueKeys.all, materialLotKeys.all],
    knownFields: [],
    keyLifetime: 'until-applied',
    onSuccess,
  });
};

export const useDivideLot = (
  onSuccess: (divided: MaterialLotDivided) => void,
): MasterWriteResult<{ lotId: number; lotQty: number }> => {
  const { client } = useApiClient();
  return useMasterWrite({
    request: ({ lotId, lotQty }, headers) =>
      client.POST('/logistics/material-lots/{lotId}:divide', {
        params: { path: { lotId }, header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body: { lotQty },
      }),
    etagPath: null,
    invalidateKeys: [materialLotIssueKeys.all, materialLotKeys.all],
    knownFields: [],
    keyLifetime: 'until-applied',
    onSuccess,
  });
};
