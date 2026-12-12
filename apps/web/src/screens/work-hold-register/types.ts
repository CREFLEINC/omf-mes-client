import type { components } from '@omf-mes/api-client';

type WorkSessionResponse = components['schemas']['WorkSession'];
type WorkSessionEventResponse = components['schemas']['WorkSessionEvent'];

export type WorkSessionEventCreate = components['schemas']['WorkSessionEventCreate'];

export type WorkOrderHoldCreate = components['schemas']['WorkOrderHold'];
export type WorkOrderResumeCreate = components['schemas']['WorkOrderResume'];

export type WorkSessionEndCreate = components['schemas']['WorkSessionEnd'];

export const RUNNING_STATUS_CODE = 'RUNNING';
export const STOPPED_STATUS_CODE = 'STOPPED';

export const isStoppedSession = (session: Pick<WorkSessionView, 'statusCode'>): boolean =>
  session.statusCode === STOPPED_STATUS_CODE;

export const isRunningSession = (session: Pick<WorkSessionView, 'statusCode'>): boolean =>
  session.statusCode === RUNNING_STATUS_CODE;

export interface WorkSessionView {
  workSessionId: number;
  workOrderId: number;
  sessionNo: number;
  startedAt: string;
  endedAt: string | null;
  statusCode: string;
  versionNo: number | null;
}

export const isOpenSession = (session: Pick<WorkSessionView, 'endedAt'>): boolean =>
  session.endedAt === null;

export const toWorkSessionView = (session: WorkSessionResponse): WorkSessionView => ({
  workSessionId: session.workSessionId,
  workOrderId: session.workOrderId,
  sessionNo: session.sessionNo,
  startedAt: session.startedAt,
  endedAt: session.endedAt ?? null,
  statusCode: session.statusCode,
  versionNo: session.versionNo ?? null,
});

export interface WorkSessionEventView {
  workSessionEventId: number;
  eventTypeCode: string;
  occurredAt: string;
  reasonCode: string | null;
  reasonName: string | null;
}

export const toWorkSessionEventView = (event: WorkSessionEventResponse): WorkSessionEventView => ({
  workSessionEventId: event.workSessionEventId,
  eventTypeCode: event.eventTypeCode,
  occurredAt: event.occurredAt,
  reasonCode: event.reasonCode ?? null,
  reasonName: event.reasonName ?? null,
});
