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

export interface BatchCloseTarget {
  workOrderId: number;
  workOrderNo: string;
  judgment: BatchCloseJudgment;
  judgmentLabel: string;
  achievementLabel: string;
}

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
