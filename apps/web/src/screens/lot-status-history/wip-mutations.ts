import type { components } from '@omf-mes/api-client';

import { useApiClient } from '../../patterns/api-context';
import { useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import { lotStatusKeys } from './query-keys';

export type WipAdjustmentCreate = components['schemas']['WipAdjustmentCreate'];
export type WipAdjustment = components['schemas']['WipAdjustment'];

const WIP_ADJUST_FIELDS = ['adjustQty', 'reasonCode', 'memo'] as const;

export interface WipAdjustMutationOptions {
  lotId: number;
  onSuccess: (data: WipAdjustment) => void;
}

export const useWipAdjustMutation = (
  options: WipAdjustMutationOptions,
): MasterWriteResult<WipAdjustmentCreate> => {
  const { client } = useApiClient();

  return useMasterWrite<WipAdjustmentCreate, WipAdjustment>({
    request: (body, headers) =>
      client.POST('/trace/lots/{lotId}/wip-adjustments', {
        params: {
          path: { lotId: options.lotId },
          header: { 'Idempotency-Key': headers['Idempotency-Key'] },
        },
        body,
      }),
    etagPath: null,
    invalidateKeys: [lotStatusKeys.detail(options.lotId), ['lot-status-history']],
    knownFields: WIP_ADJUST_FIELDS,
    keyLifetime: 'until-applied',
    onSuccess: options.onSuccess,
  });
};
