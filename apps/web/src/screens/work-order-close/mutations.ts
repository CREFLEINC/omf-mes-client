import type { components } from '@omf-mes/api-client';

import { useApiClient } from '../../patterns/api-context';
import { requireIfMatch, useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import {
  toWorkOrderCloseFact,
  workOrderCloseDetailPath,
  workOrderCloseKeys,
  type WorkOrderCloseFact,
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
            /* ⛔ 계약이 이 헤더를 필수로 요구한다 — 없으면 빈 값을 채우지 않고 멈춘다. */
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

/** 계약상 `:finalize` 본문은 `:close` 와 같은 WorkOrderClose, 응답은 WorkOrder(matchedRelationCount 포함)다. */
type WorkOrderFinalize = components['schemas']['WorkOrderClose'];
type WorkOrderFinalizeResult = components['schemas']['WorkOrder'];

export interface WorkOrderFinalizeMutationOptions {
  workOrderId: number;
  onSuccess: (data: WorkOrderCloseFact & { matchedRelationCount: number | null }) => void;
}

/**
 * 최종 마감(피처 017 · 계약 §1). 본문은 `:close` 와 같은 칸이고 마감되지 않은 W/O 에만 뜻이 있다 — 이미 마감된 W/O 는 빈
 * 본문을 보낸다. 되돌릴 수 없는 쓰기라 멱등 키는 적용될 때까지 산다(결정 #10). 성공하면 마감 화면 키를 모두 무효화해
 * 상세·미리보기·목록 칩을 다시 읽는다.
 */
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
            /* ⛔ 계약이 이 헤더를 필수로 요구한다 — 없으면 빈 값을 채우지 않고 멈춘다. */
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
