import { useCallback } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import { pendingResultCount } from '../production-result/outbox';
import type { WorkOrder } from './types';
import { EMERGENCY_WORK_ORDER_TYPE_CODE, isEmergency, isRework } from './work-order-type';

const IN_PROGRESS = 'IN_PROGRESS';
const LOOKUP_SIZE = 50;
const LOOKUP_TIMEOUT_MS = 4000;

export type PreviousWorkOrder =
  | { kind: 'closable'; workOrder: WorkOrder }
  | { kind: 'notAllowed'; workOrder: WorkOrder }
  | { kind: 'pendingResults'; workOrder: WorkOrder };

const startOf = (workOrder: WorkOrder): number => Date.parse(workOrder.plannedStartAt ?? '');

export const previousOpenWorkOrder = (
  rows: readonly WorkOrder[],
  next: WorkOrder,
): WorkOrder | null => {
  const nextStart = startOf(next);
  if (Number.isNaN(nextStart)) return null;

  return (
    rows
      .filter(
        (row) =>
          row.workOrderId !== next.workOrderId &&
          row.statusCode === IN_PROGRESS &&
          !isEmergency(row) &&
          !isRework(row) &&
          (row.processId ?? null) === (next.processId ?? null) &&
          startOf(row) <= nextStart,
      )
      .sort((a, b) => startOf(b) - startOf(a) || b.workOrderId - a.workOrderId)[0] ?? null
  );
};

export const needsPreviousCheck = (next: WorkOrder): boolean =>
  !isEmergency(next) && !isRework(next);

export const useFindPreviousWorkOrder = (): ((
  next: WorkOrder,
  equipmentId: number | null,
  canCloseHere: boolean,
) => Promise<PreviousWorkOrder | null>) => {
  const { client } = useApiClient();

  return useCallback(
    async (next, equipmentId, canCloseHere) => {
      if (equipmentId === null || !needsPreviousCheck(next)) return null;

      try {
        const data = await runRequest(() =>
          client.GET('/production/work-orders', {
            params: {
              query: {
                open: true,
                statusCode: IN_PROGRESS,
                plannedEquipmentId: equipmentId,
                excludeWorkOrderTypeCode: EMERGENCY_WORK_ORDER_TYPE_CODE,
                sort: 'plannedStartAt,desc',
                page: 1,
                size: LOOKUP_SIZE,
              },
            },
            signal: AbortSignal.timeout(LOOKUP_TIMEOUT_MS),
          }),
        );
        const workOrder = previousOpenWorkOrder(data.items, next);
        if (workOrder === null) return null;
        if (!canCloseHere) return { kind: 'notAllowed', workOrder };
        if (pendingResultCount(workOrder.workOrderId) > 0)
          return { kind: 'pendingResults', workOrder };

        return { kind: 'closable', workOrder };
      } catch {
        return null;
      }
    },
    [client],
  );
};
