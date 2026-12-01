import { createIdempotencyKey, type components } from '@omf-mes/api-client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import { fieldReturnKeys } from './queries';

type Adjustment = components['schemas']['WorkOrderCloseAdjustment'];

export interface FieldReturnInput {
  workOrderId: number;
  lotId: number;
  qty: number;
  workerNo: string;
}

/**
 * [반납 처리] — 현장 반납 기록 하나(계약 §3 `kind=FIELD_RETURN`). 재고는 움직이지 않는다.
 *
 * ⭐ 멱등 키는 한 시도에 하나 — 응답을 못 받아 다시 누르면 같은 키로 보낸다(결정 10). LOT · 수량이 바뀌면 새 시도다.
 * ⛔ 오프라인 대기열은 두지 않는다(plan — 019 와 달리 재고를 안 움직이고, 관리자가 최종 마감 화면에서 대신 등록한다).
 */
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

/** 이 단말이 만든 현장 반납 취소(계약 §3 — POP 은 자기 단말이 만든 `FIELD_RETURN` 만). */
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
    },
  });
};
