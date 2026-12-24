// @vitest-environment jsdom

import { createApiClient, type components } from '@omf-mes/api-client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createStubFetch, jsonResponse } from '../../test/api-harness';
import { drainReworkResults, enqueueReworkResult, pendingReworkResultCount } from './outbox';

const PATH = '/production/production-results';

const BODY: components['schemas']['ProductionResultCreate'] = {
  workOrderId: 1001,
  goodQty: 12,
  uomId: 1001,
  occurredAt: '2026-09-03T09:12:00+09:00',
  resultSourceCode: 'MANUAL',
};

const clientWith = (status: number) =>
  createApiClient({
    baseUrl: 'http://api.test',
    fetch: createStubFetch([
      {
        match: (request) => new URL(request.url).pathname === PATH,
        respond: () => jsonResponse({ message: '실패' }, { status }),
      },
    ]),
  }).client;

beforeEach(() => {
  globalThis.localStorage.clear();
});

afterEach(() => {
  globalThis.localStorage.clear();
});

describe('drainReworkResults — 기다리면 풀리는 실패에서 항목을 내리지 않는다', () => {
  it('서버 오류(503)면 큐에 남는다', async () => {
    enqueueReworkResult('900123', BODY);

    await expect(drainReworkResults(clientWith(503))).rejects.toThrow();

    expect(pendingReworkResultCount()).toBe(1);
  });

  it('값이 틀렸다는 거부(409)면 그 건만 내린다 — 기다려도 같은 답이 온다', async () => {
    enqueueReworkResult('900123', BODY);

    const result = await drainReworkResults(clientWith(409));

    expect(result.rejected).toBe(1);
    expect(pendingReworkResultCount()).toBe(0);
  });
});

describe('drainReworkResults — 나눈 불량 LOT', () => {
  const SPLIT = { lotId: 6101, lotNo: 'LOT-0001-S1', qty: 2, nonconformanceNo: 'NC-1' };

  it('서버가 나눈 불량 LOT 을 W/O 와 함께 돌려준다', async () => {
    enqueueReworkResult('900123', BODY);
    const client = createApiClient({
      baseUrl: 'http://api.test',
      fetch: createStubFetch([
        {
          match: (request) => new URL(request.url).pathname === PATH,
          respond: () =>
            jsonResponse({ productionResultId: 1, reworkSplit: SPLIT }, { status: 201 }),
        },
      ]),
    }).client;

    const result = await drainReworkResults(client);

    expect(result.lastSplit).toEqual({ workOrderId: BODY.workOrderId, split: SPLIT });
  });

  it('나눈 것이 없으면 null 이다', async () => {
    enqueueReworkResult('900123', BODY);
    const client = createApiClient({
      baseUrl: 'http://api.test',
      fetch: createStubFetch([
        {
          match: (request) => new URL(request.url).pathname === PATH,
          respond: () =>
            jsonResponse({ productionResultId: 1, reworkSplit: null }, { status: 201 }),
        },
      ]),
    }).client;

    const result = await drainReworkResults(client);

    expect(result.lastSplit).toBeNull();
  });
});
