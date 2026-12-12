export const EVENT_TYPE_STOP = 'STOP';
export const EVENT_TYPE_RESUME = 'RESUME';

export const DIRECTION_STOP = EVENT_TYPE_STOP;
export const DIRECTION_RESUME = EVENT_TYPE_RESUME;
export const DIRECTION_END = 'END';

export type HoldDirection = typeof DIRECTION_STOP | typeof DIRECTION_RESUME | typeof DIRECTION_END;

export const HOLD_REASON_GROUP_CODE = 'WORK_SESSION_EVENT_REASON';
