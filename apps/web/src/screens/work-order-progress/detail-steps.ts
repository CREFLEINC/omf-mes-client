import type { WorkOrder } from './types';

export const STEP_CODES = [
  'PLANNED',
  'CONFIRMED',
  'RELEASED',
  'IN_PROGRESS',
  'COMPLETED',
  'CLOSED',
] as const;

export type StepCode = (typeof STEP_CODES)[number];

export type StepState = 'done' | 'current' | 'todo';

export interface DetailStep {
  code: StepCode;
  state: StepState;
  at: string | undefined;
}

const POSITION: Record<string, number> = {
  PLANNED: 0,
  CONFIRMED: 1,
  RELEASED: 2,
  IN_PROGRESS: 3,
  SUSPENDED: 3,
  COMPLETED: 4,
  CLOSED: 5,
};

const stampOf = (workOrder: WorkOrder, code: StepCode): string | undefined => {
  if (code === 'RELEASED') return workOrder.releasedAt;
  if (code === 'COMPLETED') return workOrder.completedAt;
  if (code === 'CLOSED') return workOrder.closedAt;

  return undefined;
};

export const toDetailSteps = (workOrder: WorkOrder): DetailStep[] => {
  const position = POSITION[workOrder.statusCode];

  return STEP_CODES.map((code, index) => {
    const at = stampOf(workOrder, code);

    if (position === undefined) return { code, state: at === undefined ? 'todo' : 'done', at };

    return { code, state: index < position ? 'done' : index === position ? 'current' : 'todo', at };
  });
};
