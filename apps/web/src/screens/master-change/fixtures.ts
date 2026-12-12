import type { AuditEventView } from './types';

const BASE_EVENT: AuditEventView = {
  auditEventId: 9001,
  occurredAt: '2026-08-04T09:12:00+09:00',
  targetTypeCode: 'ITEM',
  targetId: 9101,
  eventTypeCode: 'SAMPLE_EVENT_A',
  beforeValue: { sampleFieldA: '이전 값', sampleFieldB: 3, someUnknownKey: 'SAMPLE-KEEP' },
  afterValue: { sampleFieldA: '이후 값', sampleFieldB: 3, someUnknownKey: 'SAMPLE-KEEP' },
  reason: '예시 사유 — 합성 데이터입니다',
  performedBy: 9201,
  terminalId: 9301,
  correlationId: 'SAMPLE-CORR-0001',
};

export const auditEvent = (overrides: Partial<AuditEventView> = {}): AuditEventView => ({
  ...BASE_EVENT,
  ...overrides,
});

export const auditEventFixtures: AuditEventView[] = [
  auditEvent(),
  auditEvent({
    auditEventId: 9002,
    occurredAt: '2026-08-04T10:30:00+09:00',
    targetTypeCode: 'WORKER',
    targetId: 9102,
    eventTypeCode: 'SAMPLE_EVENT_B',
    beforeValue: {},
    afterValue: {},
  }),
  auditEvent({
    auditEventId: 9003,
    occurredAt: '2026-08-05T14:05:00+09:00',
    targetId: 9103,
    eventTypeCode: 'SAMPLE_EVENT_C',
    beforeValue: null,
    afterValue: { sampleFieldC: 0 },
    reason: null,
    performedBy: null,
    terminalId: null,
    correlationId: null,
  }),
];
