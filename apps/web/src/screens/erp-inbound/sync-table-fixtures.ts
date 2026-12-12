import type { SyncTableStatus } from './sync-tables';

const BASE: SyncTableStatus = {
  interfaceCode: 'IF-ERP-ITEM-RECV',
  name: '품목',
  laneCode: 'MASTER',
  laneName: '기준정보',
  running: false,
  requestedAt: null,
  lastStartedAt: '2026-10-20T06:59:58Z',
  lastFinishedAt: '2026-10-20T07:00:00Z',
  lastStatusCode: 'SUCCEEDED',
  lastReadCount: 12,
  lastAppliedCount: 11,
  lastFailedCount: 0,
  lastHeldCount: 1,
  lastErrorMessage: null,
  nextRunAt: '2026-10-20T19:00:00Z',
};

export const syncTable = (overrides: Partial<SyncTableStatus> = {}): SyncTableStatus => ({
  ...BASE,
  ...overrides,
});
