import type { components } from '@omf-mes/api-client';

import { useApiClient } from '../../patterns/api-context';
import { useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import { productionPlanKeys } from '../production-plan/queries';
import { workOrderKeys } from '../work-order/queries';
import { productionOrderKeys } from './queries';

type ProductionOrderAutoPlanResult = components['schemas']['ProductionOrderAutoPlanResult'];

export interface AutoPlanOptions {
  onSuccess: (result: ProductionOrderAutoPlanResult) => void;
}

export const useAutoPlanMutation = (options: AutoPlanOptions): MasterWriteResult<number> => {
  const { client } = useApiClient();

  return useMasterWrite<number, ProductionOrderAutoPlanResult>({
    request: (productionOrderId, headers) =>
      client.POST('/planning/production-orders/{productionOrderId}:auto-plan', {
        params: {
          path: { productionOrderId },
          header: { 'Idempotency-Key': headers['Idempotency-Key'] },
        },
      }),
    etagPath: null,
    invalidateKeys: [productionOrderKeys.all, productionPlanKeys.all, workOrderKeys.all],
    knownFields: [],
    onSuccess: options.onSuccess,
  });
};
