import type { components } from '@omf-mes/api-client';

type AuditEventResponse = components['schemas']['AuditEvent'];

export type PageMeta = components['schemas']['PageMeta'];

export type FreeFormValues = Record<string, unknown>;

export const toFreeFormValues = (
  value: Record<string, never> | null | undefined,
): FreeFormValues | null => (value === null || value === undefined ? null : value);

export interface AuditEventView extends Omit<
  AuditEventResponse,
  'beforeValue' | 'afterValue' | 'reason' | 'performedBy' | 'terminalId' | 'correlationId'
> {
  beforeValue: FreeFormValues | null;
  afterValue: FreeFormValues | null;
  reason: string | null;
  performedBy: number | null;
  terminalId: number | null;
  correlationId: string | null;
}

export const toAuditEventView = (data: AuditEventResponse): AuditEventView => ({
  auditEventId: data.auditEventId,
  occurredAt: data.occurredAt,
  targetTypeCode: data.targetTypeCode,
  targetId: data.targetId,
  eventTypeCode: data.eventTypeCode,
  beforeValue: toFreeFormValues(data.beforeValue),
  afterValue: toFreeFormValues(data.afterValue),
  reason: data.reason ?? null,
  performedBy: data.performedBy ?? null,
  terminalId: data.terminalId ?? null,
  correlationId: data.correlationId ?? null,
});

export interface AuditEventListResult {
  items: AuditEventView[];
  page: PageMeta;
}
