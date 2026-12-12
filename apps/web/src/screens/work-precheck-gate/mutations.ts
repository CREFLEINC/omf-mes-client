import { useApiClient } from '../../patterns/api-context';
import { useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import { precheckKeys } from './queries';
import type { PrecheckDecision, PrecheckDecisionCreate } from './types';

const KNOWN_FIELDS: readonly string[] = [];

export interface RecordDecisionOptions {
  workerNo: string;
  onSuccess: (decision: PrecheckDecision) => void;
}

export const useRecordDecision = ({
  workerNo,
  onSuccess,
}: RecordDecisionOptions): MasterWriteResult<PrecheckDecisionCreate> => {
  const { client } = useApiClient();

  return useMasterWrite<PrecheckDecisionCreate, PrecheckDecision>({
    request: (body, headers) =>
      client.POST('/production/precheck-decisions', {
        params: {
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'X-Worker-No': workerNo,
          },
        },
        body,
      }),
    etagPath: null,
    invalidateKeys: [precheckKeys.all],
    knownFields: KNOWN_FIELDS,
    keyLifetime: 'until-applied',
    onSuccess,
  });
};
