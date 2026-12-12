import type { WorkOrder } from './types';

export type DelayState = 'delayed' | 'onTime' | 'unknown';

const isFinished = (workOrder: WorkOrder): boolean =>
  workOrder.completedAt !== undefined || workOrder.closedAt !== undefined;

const SERVER_DELAY: Record<string, DelayState> = {
  ON_TIME: 'onTime',
  DELAYED: 'delayed',
  UNDETERMINABLE: 'unknown',
};

export const servedDelay = (workOrder: WorkOrder): DelayState | null =>
  SERVER_DELAY[workOrder.progress?.delayStatusCode ?? ''] ?? null;

export const resolveDelay = (workOrder: WorkOrder, basisAt: Date): DelayState => {
  const served = servedDelay(workOrder);
  if (served !== null) return served;

  const plannedEnd = workOrder.plannedEndAt;

  if (plannedEnd === undefined || plannedEnd === '') return 'unknown';

  const deadline = Date.parse(plannedEnd);
  if (Number.isNaN(deadline)) return 'unknown';

  if (isFinished(workOrder)) return 'onTime';

  return deadline < basisAt.getTime() ? 'delayed' : 'onTime';
};
