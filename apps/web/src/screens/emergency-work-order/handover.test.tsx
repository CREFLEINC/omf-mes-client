import { act, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { jsonResponse, renderHookWithProviders, type StubFetch } from '../../test/api-harness';
import { type HandoverTarget, useHandoverRelease } from './handover';

const DETAIL_PATH = '/production/work-orders/7001';
const RELEASE_PATH = '/production/work-orders/7001:release';
const ETAG = 'W/"3"';

const TARGET: HandoverTarget = { workOrderId: 7001, workOrderNo: 'SYN-WO-0007', orderQty: 200 };

interface Call {
  method: string;
  path: string;
  idempotencyKey: string | null;
  ifMatch: string | null;
  body: unknown;
}

interface StubOptions {
  failDetail?: boolean;
  failRelease?: boolean;
}

const contractError = (status: number): Response =>
  jsonResponse(
    { errors: [{ scope: 'screen', code: 'SYN_CODE', message: '서버 문구' }] },
    { status },
  );

const stub = (options: StubOptions = {}): { calls: Call[]; fetch: StubFetch } => {
  const calls: Call[] = [];

  const fetch: StubFetch = async (request) => {
    const path = new URL(request.url).pathname;
    const body =
      request.method === 'POST'
        ? await request
            .clone()
            .json()
            .catch(() => undefined)
        : undefined;

    calls.push({
      method: request.method,
      path,
      idempotencyKey: request.headers.get('Idempotency-Key'),
      ifMatch: request.headers.get('If-Match'),
      body,
    });

    if (path.endsWith(':release')) {
      return options.failRelease === true
        ? contractError(500)
        : jsonResponse({ workOrderId: 7001, workOrderNo: 'SYN-WO-0007' });
    }

    if (options.failDetail === true) return contractError(500);

    return jsonResponse({ workOrderId: 7001 }, { headers: { ETag: ETAG } });
  };

  return { calls, fetch };
};

const releaseAndSettle = async (
  stubbed: { fetch: StubFetch },
  target: HandoverTarget = TARGET,
  times = 1,
) => {
  const { result } = renderHookWithProviders(() => useHandoverRelease(), { fetch: stubbed.fetch });

  act(() => {
    for (let attempt = 0; attempt < times; attempt += 1) result.current.release(target);
  });
  await waitFor(() => {
    expect(result.current.releasingId).toBeNull();
  });

  return result;
};

describe('useHandoverRelease', () => {
  it('⚠ 상세로 토큰을 얻고 배포한다 — 만들어진 순간을 보지 못한 W/O 다', async () => {
    const stubbed = stub();
    await releaseAndSettle(stubbed);

    expect(stubbed.calls.map((call) => `${call.method} ${call.path}`)).toEqual([
      `GET ${DETAIL_PATH}`,
      `POST ${RELEASE_PATH}`,
    ]);
    expect(stubbed.calls[1]?.ifMatch).toBe(ETAG);
  });

  it('⛔ 지시수량 전량을 한 슬롯으로 보낸다 — 값을 비우거나 지어내지 않는다', async () => {
    const stubbed = stub();
    await releaseAndSettle(stubbed);

    expect(stubbed.calls[1]?.body).toEqual({ lotSize: 200 });
  });

  it('⛔ 같은 틱에 두 번 눌러도 한 번만 나간다', async () => {
    const stubbed = stub();
    await releaseAndSettle(stubbed, TARGET, 2);

    expect(stubbed.calls.filter((call) => call.path.endsWith(':release'))).toHaveLength(1);
  });

  it('⛔ 수량을 읽을 수 없으면 아무것도 보내지 않는다', async () => {
    const stubbed = stub();
    await releaseAndSettle(stubbed, { ...TARGET, orderQty: 0 });

    expect(stubbed.calls).toHaveLength(0);
  });
});
