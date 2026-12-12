import type { components } from '@omf-mes/api-client';

import { useApiClient } from '../../patterns/api-context';
import { requireIfMatch, useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import {
  toWorkOrderCloseFact,
  workOrderCloseDetailPath,
  workOrderCloseKeys,
  type WorkOrderCloseAdjustment,
  type WorkOrderCloseAdjustmentBatchCreate,
  type WorkOrderCloseAdjustmentCreate,
  type WorkOrderCloseFact,
  type WipInputConfirmCreate,
} from './queries';

type WorkOrder = components['schemas']['WorkOrder'];
type WorkOrderClose = components['schemas']['WorkOrderClose'];

const WORK_ORDER_CLOSE_FIELDS = ['remainderDispositionCode', 'reasonCode', 'remarks'] as const;

export interface WorkOrderCloseMutationOptions {
  workOrderId: number;
  onSuccess: (data: WorkOrderCloseFact) => void;
}

export const useWorkOrderCloseMutation = (
  options: WorkOrderCloseMutationOptions,
): MasterWriteResult<WorkOrderClose> => {
  const { client } = useApiClient();

  return useMasterWrite<WorkOrderClose, WorkOrder>({
    request: (body, headers) =>
      client.POST('/production/work-orders/{workOrderId}:close', {
        params: {
          path: { workOrderId: options.workOrderId },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': requireIfMatch(headers),
          },
        },
        body,
      }),
    etagPath: workOrderCloseDetailPath(options.workOrderId),
    invalidateKeys: [workOrderCloseKeys.all],
    knownFields: WORK_ORDER_CLOSE_FIELDS,
    keyLifetime: 'until-applied',
    onSuccess: (data) => {
      options.onSuccess(toWorkOrderCloseFact(data));
    },
  });
};

type WorkOrderFinalize = components['schemas']['WorkOrderClose'];
type WorkOrderFinalizeResult = components['schemas']['WorkOrder'];

export interface WorkOrderFinalizeMutationOptions {
  workOrderId: number;
  onSuccess: (data: WorkOrderCloseFact & { matchedRelationCount: number | null }) => void;
}

export const useWorkOrderFinalizeMutation = (
  options: WorkOrderFinalizeMutationOptions,
): MasterWriteResult<WorkOrderFinalize> => {
  const { client } = useApiClient();

  return useMasterWrite<WorkOrderFinalize, WorkOrderFinalizeResult>({
    request: (body, headers) =>
      client.POST('/production/work-orders/{workOrderId}:finalize', {
        params: {
          path: { workOrderId: options.workOrderId },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': requireIfMatch(headers),
          },
        },
        body,
      }),
    etagPath: workOrderCloseDetailPath(options.workOrderId),
    invalidateKeys: [workOrderCloseKeys.all],
    knownFields: WORK_ORDER_CLOSE_FIELDS,
    keyLifetime: 'until-applied',
    onSuccess: (data) => {
      options.onSuccess({
        ...toWorkOrderCloseFact(data),
        matchedRelationCount: data.matchedRelationCount ?? null,
      });
    },
  });
};

const CLOSE_ADJUSTMENT_FIELDS = ['qty', 'reason', 'lotId', 'balanceId', 'destination'] as const;

export interface CloseAdjustmentMutationOptions {
  workOrderId: number;
  onSuccess: (data: WorkOrderCloseAdjustment) => void;
}

export const useCloseAdjustmentCreateMutation = (
  options: CloseAdjustmentMutationOptions,
): MasterWriteResult<WorkOrderCloseAdjustmentCreate> => {
  const { client } = useApiClient();

  return useMasterWrite<WorkOrderCloseAdjustmentCreate, WorkOrderCloseAdjustment>({
    request: (body, headers) =>
      client.POST('/production/work-orders/{workOrderId}/close-adjustments', {
        params: {
          path: { workOrderId: options.workOrderId },
          header: { 'Idempotency-Key': headers['Idempotency-Key'] },
        },
        body,
      }),
    etagPath: null,
    invalidateKeys: [workOrderCloseKeys.all],
    knownFields: CLOSE_ADJUSTMENT_FIELDS,
    keyLifetime: 'until-applied',
    onSuccess: options.onSuccess,
  });
};

export interface CloseAdjustmentBatchMutationOptions {
  workOrderId: number;
  onSuccess: (data: WorkOrderCloseAdjustment[]) => void;
}

export const useCloseAdjustmentBatchMutation = (
  options: CloseAdjustmentBatchMutationOptions,
): MasterWriteResult<WorkOrderCloseAdjustmentBatchCreate> => {
  const { client } = useApiClient();

  return useMasterWrite<WorkOrderCloseAdjustmentBatchCreate, { items: WorkOrderCloseAdjustment[] }>(
    {
      request: (body, headers) =>
        client.POST('/production/work-orders/{workOrderId}/close-adjustments:batch', {
          params: {
            path: { workOrderId: options.workOrderId },
            header: { 'Idempotency-Key': headers['Idempotency-Key'] },
          },
          body,
        }),
      etagPath: null,
      invalidateKeys: [workOrderCloseKeys.all],
      knownFields: [],
      keyLifetime: 'until-applied',
      onSuccess: (data) => options.onSuccess(data.items),
    },
  );
};

export const useCloseAdjustmentCancelMutation = (
  options: CloseAdjustmentMutationOptions,
): MasterWriteResult<{ adjustmentId: number }> => {
  const { client } = useApiClient();

  return useMasterWrite<{ adjustmentId: number }, WorkOrderCloseAdjustment>({
    request: ({ adjustmentId }, headers) =>
      client.POST('/production/work-orders/{workOrderId}/close-adjustments/{adjustmentId}:cancel', {
        params: {
          path: { workOrderId: options.workOrderId, adjustmentId },
          header: { 'Idempotency-Key': headers['Idempotency-Key'] },
        },
      }),
    etagPath: null,
    invalidateKeys: [workOrderCloseKeys.all],
    knownFields: [],
    keyLifetime: 'until-applied',
    onSuccess: options.onSuccess,
  });
};

type MaterialConsumption = components['schemas']['MaterialConsumption'];

const WIP_INPUT_FIELDS = ['qty', 'inputQty', 'reason', 'lotId'] as const;

export interface WipInputConfirmMutationOptions {
  workOrderId: number;
  onSuccess: (data: MaterialConsumption) => void;
}

export const useWipInputConfirmMutation = (
  options: WipInputConfirmMutationOptions,
): MasterWriteResult<WipInputConfirmCreate> => {
  const { client } = useApiClient();

  return useMasterWrite<WipInputConfirmCreate, MaterialConsumption>({
    request: (body, headers) =>
      client.POST('/production/work-orders/{workOrderId}/wip-inputs', {
        params: {
          path: { workOrderId: options.workOrderId },
          header: { 'Idempotency-Key': headers['Idempotency-Key'] },
        },
        body,
      }),
    etagPath: null,
    invalidateKeys: [workOrderCloseKeys.all],
    knownFields: WIP_INPUT_FIELDS,
    keyLifetime: 'until-applied',
    onSuccess: options.onSuccess,
  });
};
