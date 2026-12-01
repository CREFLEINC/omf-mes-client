import type { components } from '@omf-mes/api-client';

import { useApiClient } from '../../patterns/api-context';
import { requireIfMatch, useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import {
  toWorkOrderCloseFact,
  workOrderCloseDetailPath,
  workOrderCloseKeys,
  type WorkOrderCloseAdjustment,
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

/** 기록 등록 대화의 칸 — 서버 필드 오류를 칸 아래에 붙인다. */
const CLOSE_ADJUSTMENT_FIELDS = ['qty', 'reason', 'lotId', 'balanceId'] as const;

export interface CloseAdjustmentMutationOptions {
  workOrderId: number;
  onSuccess: (data: WorkOrderCloseAdjustment) => void;
}

/**
 * 소모 조정 기록 등록(피처 020 계약 §3). W/O 행 버전(If-Match)을 쓰지 않는 하위 기록이라 멱등 키만 싣는다 — W/O 잠금은
 * 서버가 `FOR SHARE` 로 본다. 409 `STOCK_UNCONFIRMED` 뒤 `stockUnconfirmed: true` 로 다시 보내면 본문이 달라져 새 키가
 * 선다(`until-applied` 는 같은 본문만 키를 잇는다). 성공하면 미리보기·기록·목록을 다시 읽는다.
 */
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

/** 소모 조정 기록 취소 — 채움 차감이면 서버가 역전기한다. 본문 없음. */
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

/** [반제품 투입 확인] 칸 — 서버 필드 오류를 칸 아래에 붙인다. */
/* 409 `WIP_QTY_EXCEEDED` 는 `inputQty` 칸으로 온다(계약 §3) — 수량 칸 아래에 붙인다. */
const WIP_INPUT_FIELDS = ['qty', 'inputQty', 'reason', 'lotId'] as const;

export interface WipInputConfirmMutationOptions {
  workOrderId: number;
  onSuccess: (data: MaterialConsumption) => void;
}

/**
 * 관리자 반제품 투입 확인(피처 018 계약 §3 · K-1). W/O 행 버전(If-Match)을 쓰지 않는 투입 기록이라 멱등 키만 싣는다 — 두 번
 * 눌러도 한 건. ⛔ 취소 오퍼레이션이 없다 — 화면이 등록 전에 다시 확인시킨다. 성공하면 미리보기 · 목록 칩을 다시 읽는다.
 */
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
