import { createIdempotencyKey, type ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { runRequest, toApiError } from '../../patterns/request';
import type { WorkOrderCloseRemainderDisposition } from './close-input-draft';
import { toWorkOrderCloseRequest } from './close-request';
import { workOrderCloseDetailPath, workOrderCloseKeys } from './queries';

const t = messages.workOrderClose.batch;

export type BatchCloseJudgment = 'NORMAL' | 'UNDER' | 'OVER';

/** 목록에서 체크한 작업지시 한 건 — 판정을 아는 줄만 체크할 수 있다. */
export interface BatchCloseTarget {
  workOrderId: number;
  workOrderNo: string;
  judgment: BatchCloseJudgment;
  judgmentLabel: string;
  achievementLabel: string;
}

/** 미달 · 초과에 함께 적용하는 입력(사용자 결정 2026-12-10 안 B). 잔량 처리는 처음에 비어 있다. */
export interface BatchCloseInput {
  reasonCode: string;
  remainder: WorkOrderCloseRemainderDisposition | null;
}

export type BatchCloseOutcome =
  | { workOrderId: number; workOrderNo: string; ok: true }
  | { workOrderId: number; workOrderNo: string; ok: false; message: string };

export const countBatchJudgments = (
  targets: readonly BatchCloseTarget[],
): Record<BatchCloseJudgment, number> => ({
  NORMAL: targets.filter((target) => target.judgment === 'NORMAL').length,
  UNDER: targets.filter((target) => target.judgment === 'UNDER').length,
  OVER: targets.filter((target) => target.judgment === 'OVER').length,
});

/** 고른 작업지시가 요구하는 입력을 다 골랐는가 — 미달 · 초과가 있으면 사유, 미달이 있으면 잔량 처리. */
export const isBatchCloseInputComplete = (
  targets: readonly BatchCloseTarget[],
  input: BatchCloseInput,
): boolean => {
  const counts = countBatchJudgments(targets);
  if (counts.UNDER + counts.OVER > 0 && input.reasonCode.trim() === '') return false;
  if (counts.UNDER > 0 && input.remainder === null) return false;
  return true;
};

const firstMessage = (errors: readonly { message?: string }[]): string | undefined =>
  errors.find((error) => (error.message ?? '').trim() !== '')?.message;

/** 마감하지 못한 까닭 한 줄 — 서버가 준 문구가 있으면 그대로, 없으면 종류별 문구. */
export const batchCloseFailureText = (error: ApiError): string => {
  switch (error.kind) {
    case 'network':
      return t.failed.network;
    case 'conflict':
      return error.message.trim() === '' ? t.failed.conflict : error.message;
    case 'stateLocked':
    case 'validation':
      return firstMessage(error.errors) ?? t.failed.other;
    case 'http':
      return error.message !== undefined && error.message.trim() !== ''
        ? error.message
        : t.failed.other;
  }
};

/**
 * 일괄 마감 실행 — 서버에 일괄 API 가 없어 작업지시마다 상세를 다시 읽고(최신 판정과 ETag) `:close` 를 차례로 보낸다.
 * 한 건이 실패해도 나머지는 이어 간다. 판정이 확인 창에서 본 것과 달라졌으면 보내지 않는다(입력이 맞지 않을 수 있다).
 */
export const useWorkOrderBatchClose = (): ((
  targets: readonly BatchCloseTarget[],
  input: BatchCloseInput,
  onProgress: (done: number) => void,
) => Promise<BatchCloseOutcome[]>) => {
  const { client, etags } = useApiClient();
  const queryClient = useQueryClient();

  return useCallback(
    async (targets, input, onProgress) => {
      const outcomes: BatchCloseOutcome[] = [];
      for (const target of targets) {
        const base = { workOrderId: target.workOrderId, workOrderNo: target.workOrderNo };
        try {
          const workOrder = await runRequest(() =>
            client.GET('/production/work-orders/{workOrderId}', {
              params: { path: { workOrderId: target.workOrderId }, query: { withProgress: true } },
            }),
          );
          const judgment = workOrder.progress?.completionJudgmentCode;
          const body =
            judgment === target.judgment
              ? toWorkOrderCloseRequest({
                  completionJudgmentCode: judgment,
                  remainderDispositionCode: judgment === 'UNDER' ? input.remainder : null,
                  reasonCode: judgment === 'NORMAL' ? '' : input.reasonCode,
                  remarks: '',
                })
              : null;
          const ifMatch = etags.ifMatch(workOrderCloseDetailPath(target.workOrderId));
          if (body === null) {
            outcomes.push({ ...base, ok: false, message: t.failed.judgmentChanged });
          } else if (ifMatch === undefined) {
            outcomes.push({ ...base, ok: false, message: t.failed.conflict });
          } else {
            await runRequest(() =>
              client.POST('/production/work-orders/{workOrderId}:close', {
                params: {
                  path: { workOrderId: target.workOrderId },
                  header: { 'Idempotency-Key': createIdempotencyKey(), 'If-Match': ifMatch },
                },
                body,
              }),
            );
            outcomes.push({ ...base, ok: true });
          }
        } catch (error) {
          outcomes.push({ ...base, ok: false, message: batchCloseFailureText(toApiError(error)) });
        }
        onProgress(outcomes.length);
      }
      await queryClient.invalidateQueries({ queryKey: workOrderCloseKeys.all });
      return outcomes;
    },
    [client, etags, queryClient],
  );
};
