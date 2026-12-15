import type { IntegrationMessageRow } from './types';

const BASE_ROW: IntegrationMessageRow = {
  integrationMessageId: 9001,
  messageKey: 'SAMPLE-KEY-0001',
  interfaceCode: 'IF-SAMPLE-A',
  directionCode: 'OUTBOUND',
  targetTypeCode: 'SAMPLE_TARGET',
  targetId: 9101,
  documentNo: null,
  statusCode: 'FAILED',
  retryCount: 3,
  lastErrorMessage: '연계 대상 시스템 응답 없음',
  createdAt: '2026-08-04T09:12:00+09:00',
  availableAt: '2026-08-04T09:20:00+09:00',
  sentAt: null,
  completedAt: null,
  lockedAt: null,
  lockedBy: null,
};

export const messageRow = (
  overrides: Partial<IntegrationMessageRow> = {},
): IntegrationMessageRow => ({ ...BASE_ROW, ...overrides });

export const messageRowFixtures: IntegrationMessageRow[] = [
  messageRow(),
  messageRow({
    integrationMessageId: 9002,
    messageKey: 'SAMPLE-KEY-0002',
    interfaceCode: 'IF-SAMPLE-B',
    directionCode: 'INBOUND',
    statusCode: 'ERROR',
    retryCount: 0,
    lockedBy: 'sync-worker-01',
    lockedAt: '2026-08-04T11:20:00+09:00',
    sentAt: '2026-08-04T09:13:00+09:00',
  }),
  messageRow({
    integrationMessageId: 9003,
    messageKey: 'SAMPLE-KEY-0003',
    retryCount: 12,
    lastErrorMessage: null,
    availableAt: '2099-12-31T23:30:00+09:00',
  }),
];
