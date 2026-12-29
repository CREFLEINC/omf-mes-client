import type { components } from '@omf-mes/api-client';
import { useRef } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import { materialIssueRequestKeys } from './queries';
import { toCreatedRequestView, type CreatedRequestView } from './types';
import type { MaterialIssueRequestCreate, MaterialIssueRequestCreated } from './types';
import { workOrderCloseKeys } from '../work-order-close/queries';
import { workOrderProgressKeys } from '../work-order-progress/queries';

export type PlannedStockConflictDetail =
  components['schemas']['PlannedStockConflictResponse']['plannedStockConflicts'][number];
import { HEADER_FORM_FIELDS } from './validation';

export const PLANNED_STOCK_CONFLICT = 'PLANNED_STOCK_CONFLICT';

export interface PlannedStockConflict {
  details: PlannedStockConflictDetail[];
  overridable: boolean;
  noStockedWarehouse: boolean;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

export const readPlannedStockConflict = (body: unknown): PlannedStockConflict | null => {
  if (!isRecord(body) || !Array.isArray(body.plannedStockConflicts)) return null;
  const details = body.plannedStockConflicts.filter(
    isRecord,
  ) as unknown as PlannedStockConflictDetail[];
  return {
    details,
    overridable: details.length > 0 && details.every((detail) => detail.overridable),
    noStockedWarehouse: details.some((detail) => detail.noStockedWarehouse === true),
  };
};

export const useMaterialIssueRequestMutation = (options: {
  onSuccess: (data: CreatedRequestView) => void;
  onPlannedStockConflict: (conflict: PlannedStockConflict) => void;
}): MasterWriteResult<MaterialIssueRequestCreate> => {
  const { client } = useApiClient();
  const lastBodyRef = useRef<MaterialIssueRequestCreate | null>(null);

  return useMasterWrite<MaterialIssueRequestCreate, MaterialIssueRequestCreated>({
    request: async (body, headers) => {
      lastBodyRef.current = body;
      const result = await client.POST('/logistics/material-issue-requests', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body,
      });
      if (result.response.status === 409) {
        const conflict = readPlannedStockConflict(result.error);
        if (conflict !== null) options.onPlannedStockConflict(conflict);
      }
      return result;
    },
    etagPath: null,
    invalidateKeys: [
      materialIssueRequestKeys.existingAll,
      materialIssueRequestKeys.freeStockAll,
      workOrderProgressKeys.all,
      workOrderCloseKeys.finalClosePreviewAll,
    ],
    knownFields: HEADER_FORM_FIELDS,
    keyLifetime: 'until-applied',
    onSuccess: (data) => {
      options.onSuccess(toCreatedRequestView(data, lastBodyRef.current ?? {}));
    },
  });
};
