import type { WorkOrder } from './types';

export const HELD_STATUS_CODES: readonly string[] = ['SUSPENDED'];

export const isHeld = (workOrder: WorkOrder): boolean => {
  const code = (workOrder.statusCode ?? '').trim();

  return code !== '' && HELD_STATUS_CODES.includes(code);
};

export type WorkOrderStatusKey = 'released' | 'inProgress' | 'suspended';

const STATUS_KEYS: Readonly<Record<string, WorkOrderStatusKey>> = {
  RELEASED: 'released',
  IN_PROGRESS: 'inProgress',
  SUSPENDED: 'suspended',
};

export const statusKeyOf = (workOrder: WorkOrder): WorkOrderStatusKey | null =>
  STATUS_KEYS[(workOrder.statusCode ?? '').trim()] ?? null;
