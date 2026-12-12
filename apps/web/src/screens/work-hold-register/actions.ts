import { DIRECTION_END, EVENT_TYPE_RESUME, EVENT_TYPE_STOP } from './codes';
import type { HoldDirection } from './codes';

export interface ActionAvailability {
  canStop: boolean;
  canResume: boolean;
  canEnd: boolean;
}

export interface ActionInputs {
  running: boolean;
  stopped: boolean;
  lastQueuedType: HoldDirection | null;
  lastSentType: HoldDirection | null;
  isRefetching: boolean;
}

export const resolveActions = ({
  running,
  stopped,
  lastQueuedType,
  lastSentType,
  isRefetching,
}: ActionInputs): ActionAvailability => {
  const inFlight = lastQueuedType ?? (isRefetching ? lastSentType : null);

  if (inFlight === null) return { canStop: running, canResume: stopped, canEnd: running };

  if (inFlight === DIRECTION_END) return { canStop: false, canResume: false, canEnd: false };

  return {
    canStop: inFlight === EVENT_TYPE_RESUME,
    canResume: inFlight === EVENT_TYPE_STOP,
    canEnd: inFlight === EVENT_TYPE_RESUME,
  };
};
