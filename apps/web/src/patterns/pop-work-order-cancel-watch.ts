import { STATE_LOCKED_CODE, isUnauthenticated } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useNavigate } from 'react-router';

import { popWorkOrderKeys, usePopWorkOrder } from './pop-process-gate';
import { POP_WORK_ENTRY_PATH } from './pop-screen-catalog';
import { puToast } from './pop-uniform';
import { toApiError } from './request';

export const WORK_ORDER_WATCH_INTERVAL_MS = 10_000;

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
  const workOrder = usePopWorkOrder(workOrderId, WORK_ORDER_WATCH_INTERVAL_MS).data;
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
      void queryClient.invalidateQueries({ queryKey: popWorkOrderKeys.detail(workOrderId) });
    });
  }, [queryClient, workOrderId]);
};
