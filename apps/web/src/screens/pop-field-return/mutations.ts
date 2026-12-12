import { createIdempotencyKey, type components } from '@omf-mes/api-client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import type { LotReturnDestination } from './lines';
import { fieldReturnKeys } from './queries';

type Adjustment = components['schemas']['WorkOrderCloseAdjustment'];
type SettledPlans = components['schemas']['TransferPlanSettleResult'];

export interface FieldReturnInput {
  workOrderId: number;
  lotId: number;
  qty: number;
  workerNo: string;
}

export const useFieldReturnCreate = () => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const attempt = useRef<{ target: string; key: string } | null>(null);

  return useMutation({
    mutationFn: async (input: FieldReturnInput): Promise<Adjustment> => {
      const target = JSON.stringify([input.workOrderId, input.lotId, input.qty]);
      if (attempt.current === null || attempt.current.target !== target)
        attempt.current = { target, key: createIdempotencyKey() };
      const result = await runRequest(() =>
        client.POST('/production/work-orders/{workOrderId}/close-adjustments', {
          params: {
            path: { workOrderId: input.workOrderId },
            header: {
              'Idempotency-Key': attempt.current?.key ?? createIdempotencyKey(),
              'X-Worker-No': input.workerNo,
            },
          },
          body: { kind: 'FIELD_RETURN', lotId: input.lotId, qty: input.qty },
        }),
      );
      attempt.current = null;
      return result;
    },
    onSuccess: (_data, input) => {
      void queryClient.invalidateQueries({ queryKey: fieldReturnKeys.lots(input.workOrderId) });
    },
  });
};

export interface LotReturnInput {
  workOrderId: number;
  lotId: number;
  qty: number;
  destination: LotReturnDestination;
  workerNo: string;
}

export const useLotReturnCreate = () => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const attempt = useRef<{ target: string; key: string } | null>(null);

  return useMutation({
    mutationFn: async (input: LotReturnInput): Promise<Adjustment> => {
      const target = JSON.stringify([input.workOrderId, input.lotId, input.qty, input.destination]);
      if (attempt.current === null || attempt.current.target !== target)
        attempt.current = { target, key: createIdempotencyKey() };
      const result = await runRequest(() =>
        client.POST('/production/work-orders/{workOrderId}/close-adjustments', {
          params: {
            path: { workOrderId: input.workOrderId },
            header: {
              'Idempotency-Key': attempt.current?.key ?? createIdempotencyKey(),
              'X-Worker-No': input.workerNo,
            },
          },
          body: {
            kind: 'PRODUCTION_LOT_RETURN',
            lotId: input.lotId,
            qty: input.qty,
            destination: input.destination,
          },
        }),
      );
      attempt.current = null;
      return result;
    },
    onSuccess: (_data, input) => {
      void queryClient.invalidateQueries({ queryKey: fieldReturnKeys.lots(input.workOrderId) });
    },
  });
};

export interface ScrapInput {
  workOrderId: number;
  lotId: number;
  qty: number;
  reasonCode: string;
  workerNo: string;
}

export const useScrapCreate = () => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const attempt = useRef<{ target: string; key: string } | null>(null);

  return useMutation({
    mutationFn: async (input: ScrapInput): Promise<Adjustment> => {
      const target = JSON.stringify([input.workOrderId, input.lotId, input.qty, input.reasonCode]);
      if (attempt.current === null || attempt.current.target !== target)
        attempt.current = { target, key: createIdempotencyKey() };
      const result = await runRequest(() =>
        client.POST('/production/work-orders/{workOrderId}/close-adjustments', {
          params: {
            path: { workOrderId: input.workOrderId },
            header: {
              'Idempotency-Key': attempt.current?.key ?? createIdempotencyKey(),
              'X-Worker-No': input.workerNo,
            },
          },
          body: {
            kind: 'SCRAP',
            lotId: input.lotId,
            qty: input.qty,
            reasonCode: input.reasonCode,
          },
        }),
      );
      attempt.current = null;
      return result;
    },
    onSuccess: (_data, input) => {
      void queryClient.invalidateQueries({ queryKey: fieldReturnKeys.lots(input.workOrderId) });
    },
  });
};

export interface TransferInput {
  workOrderId: number;
  lotId: number;
  qty: number;
  toWorkOrderId: number;
  workerNo: string;
}

export const useTransferCreate = () => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const attempt = useRef<{ target: string; key: string } | null>(null);

  return useMutation({
    mutationFn: async (input: TransferInput): Promise<Adjustment> => {
      const target = JSON.stringify([
        input.workOrderId,
        input.lotId,
        input.qty,
        input.toWorkOrderId,
      ]);
      if (attempt.current === null || attempt.current.target !== target)
        attempt.current = { target, key: createIdempotencyKey() };
      const result = await runRequest(() =>
        client.POST('/production/work-orders/{workOrderId}/close-adjustments', {
          params: {
            path: { workOrderId: input.workOrderId },
            header: {
              'Idempotency-Key': attempt.current?.key ?? createIdempotencyKey(),
              'X-Worker-No': input.workerNo,
            },
          },
          body: {
            kind: 'TRANSFER',
            lotId: input.lotId,
            qty: input.qty,
            toWorkOrderId: input.toWorkOrderId,
          },
        }),
      );
      attempt.current = null;
      return result;
    },
    onSuccess: (_data, input) => {
      void queryClient.invalidateQueries({ queryKey: fieldReturnKeys.lots(input.workOrderId) });
      void queryClient.invalidateQueries({
        queryKey: fieldReturnKeys.transfers(input.workOrderId),
      });
    },
  });
};

export const useFieldReturnCancel = () => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const attempt = useRef<{ target: number; key: string } | null>(null);

  return useMutation({
    mutationFn: async (input: {
      workOrderId: number;
      adjustmentId: number;
      workerNo: string;
    }): Promise<Adjustment> => {
      if (attempt.current === null || attempt.current.target !== input.adjustmentId)
        attempt.current = { target: input.adjustmentId, key: createIdempotencyKey() };
      const result = await runRequest(() =>
        client.POST(
          '/production/work-orders/{workOrderId}/close-adjustments/{adjustmentId}:cancel',
          {
            params: {
              path: { workOrderId: input.workOrderId, adjustmentId: input.adjustmentId },
              header: {
                'Idempotency-Key': attempt.current?.key ?? createIdempotencyKey(),
                'X-Worker-No': input.workerNo,
              },
            },
          },
        ),
      );
      attempt.current = null;
      return result;
    },
    onSuccess: (_data, input) => {
      void queryClient.invalidateQueries({ queryKey: fieldReturnKeys.lots(input.workOrderId) });
      void queryClient.invalidateQueries({
        queryKey: fieldReturnKeys.transfers(input.workOrderId),
      });
    },
  });
};

export const useTransferPlanSettle = () => {
  const { client } = useApiClient();
  const attempt = useRef<{ target: number; key: string } | null>(null);

  return useMutation({
    mutationFn: async (input: { workOrderId: number; workerNo: string }): Promise<SettledPlans> => {
      if (attempt.current === null || attempt.current.target !== input.workOrderId)
        attempt.current = { target: input.workOrderId, key: createIdempotencyKey() };
      return runRequest(() =>
        client.POST('/production/work-orders/{workOrderId}/transfer-plans:settle', {
          params: {
            path: { workOrderId: input.workOrderId },
            header: {
              'Idempotency-Key': attempt.current?.key ?? createIdempotencyKey(),
              'X-Worker-No': input.workerNo,
            },
          },
        }),
      );
    },
  });
};
