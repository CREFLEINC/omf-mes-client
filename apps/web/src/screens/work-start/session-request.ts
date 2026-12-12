import type { ControlOverride, WorkOrder, WorkSessionCreate } from './types';

export interface SessionRequestInput {
  workOrder: WorkOrder;
  equipmentId: number | null;
  startedAt: string;
  controlOverride?: ControlOverride | null;
  coWorkerIds?: readonly number[];
}

export const toSessionRequest = ({
  workOrder,
  equipmentId,
  startedAt,
  controlOverride = null,
  coWorkerIds = [],
}: SessionRequestInput): WorkSessionCreate => ({
  workOrderId: workOrder.workOrderId,
  startedAt,
  ...(equipmentId === null ? {} : { equipmentId }),
  ...(workOrder.plannedMoldId === undefined ? {} : { moldId: workOrder.plannedMoldId }),
  ...(controlOverride === null ? {} : { controlOverride }),
  ...(coWorkerIds.length === 0 ? {} : { workerIds: [...coWorkerIds] }),
});
