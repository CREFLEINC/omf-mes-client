import { useApiClient } from '../../patterns/api-context';
import { useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import { toolUsageKeys } from './queries';
import type { ToolUsage, ToolUsageCreate } from './types';

export interface ToolUsageWriteOptions {
  workerNo: string;
  onSuccess: (usage: ToolUsage) => void;
}

const KNOWN_FIELDS = ['shotCount', 'conversionBaseQty'] as const;

export const useToolUsageWrite = ({
  workerNo,
  onSuccess,
}: ToolUsageWriteOptions): MasterWriteResult<ToolUsageCreate> => {
  const { client } = useApiClient();

  return useMasterWrite<ToolUsageCreate, ToolUsage>({
    request: (body, headers) =>
      client.POST('/maintenance/tool-usages', {
        params: {
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'X-Worker-No': workerNo,
          },
        },
        body,
      }),
    etagPath: null,
    invalidateKeys: [toolUsageKeys.tools],
    knownFields: KNOWN_FIELDS,
    keyLifetime: 'until-applied',
    onSuccess,
  });
};
