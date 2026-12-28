import { STATE_LOCKED_CODE, isUnauthenticated } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router';

import { popWorkOrderKeys } from './pop-process-gate';
import { POP_WORK_ENTRY_PATH } from './pop-screen-catalog';
import { puToast } from './pop-uniform';
import { popWorkOrderWatchKeys, usePopWorkOrderWatch } from './pop-work-order-watch';
import { toApiError } from './request';

const CANCELLED = 'CANCELLED';

export const isWorkOrderLockedItem = (item: { field?: string; code: string }): boolean =>
  item.field === 'workOrderId' && item.code === STATE_LOCKED_CODE;

export const shouldRecheckWorkOrder = (error: unknown): boolean => {
  const apiError = toApiError(error);

  if (isUnauthenticated(apiError)) return true;

  return apiError.kind === 'stateLocked' && apiError.errors.some(isWorkOrderLockedItem);
};

export const usePopWorkOrderCancelWatch = (workOrderId: number | null): void => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const watch = usePopWorkOrderWatch(workOrderId);
  const workOrder = watch.data;
  const isCancelled = workOrderId !== null && workOrder?.statusCode === CANCELLED;
  const workOrderNo = workOrder?.workOrderNo ?? '';

  useEffect(() => {
    if (!isCancelled) return;
    puToast(messages.popChrome.workOrderCancelled(workOrderNo), 'warn');
    void navigate(POP_WORK_ENTRY_PATH, { replace: true });
  }, [isCancelled, workOrderNo, navigate]);

  useEffect(() => {
    if (workOrderId === null) return undefined;

    return queryClient.getMutationCache().subscribe((event) => {
      if (event.type !== 'updated' || event.action.type !== 'error') return;
      if (!shouldRecheckWorkOrder(event.action.error)) return;
      void queryClient.invalidateQueries({ queryKey: popWorkOrderWatchKeys.watch(workOrderId) });
    });
  }, [queryClient, workOrderId]);

  // 상세는 주기로 다시 읽지 않는다 — 계획이 바뀌었거나(판 번호) 못 읽게 됐을 때(마감·완료)만 다시 읽는다.
  const seen = watch.isPending
    ? null
    : [workOrderId, watch.isError, workOrder?.statusCode, workOrder?.versionNo].join('|');
  const lastSeen = useRef<{ workOrderId: number; seen: string } | null>(null);
  useEffect(() => {
    if (workOrderId === null || seen === null) return;
    const last = lastSeen.current;
    lastSeen.current = { workOrderId, seen };
    if (last === null || last.workOrderId !== workOrderId || last.seen === seen) return;
    void queryClient.invalidateQueries({ queryKey: popWorkOrderKeys.detail(workOrderId) });
  }, [queryClient, workOrderId, seen]);
};
