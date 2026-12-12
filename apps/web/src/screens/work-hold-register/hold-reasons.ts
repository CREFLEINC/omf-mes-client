import { messages } from '@omf-mes/i18n';

const t = messages.workHoldRegister;

export const WORK_SESSION_EVENT_TYPES = [
  'START',
  'STOP',
  'RESUME',
  'END',
  'CONTROL_OVERRIDE',
] as const;

export type WorkSessionEventTypeCode = (typeof WORK_SESSION_EVENT_TYPES)[number];

const EVENT_TYPE_NAMES: Record<WorkSessionEventTypeCode, string> = t.eventTypes;

export const eventTypeName = (code: string): string =>
  code in EVENT_TYPE_NAMES ? EVENT_TYPE_NAMES[code as WorkSessionEventTypeCode] : code;

export const sessionStatusName = (code: string): string =>
  code in t.sessionStatus ? t.sessionStatus[code as keyof typeof t.sessionStatus] : code;
