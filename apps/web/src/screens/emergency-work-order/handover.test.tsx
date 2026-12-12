import { act, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { jsonResponse, renderHookWithProviders, type StubFetch } from '../../test/api-harness';
import { type HandoverTarget, toHandoverTarget, useHandoverRelease } from './handover';
import type { WorkOrder } from './types';
import { EMERGENCY_WORK_ORDER_TYPE_CODE } from './work-order-type';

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

describe('toHandoverTarget', () => {
  it('목록의 한 줄에서 배포에 필요한 것만 꺼낸다', () => {
    const workOrder = {
      workOrderId: 7001,
      workOrderNo: 'SYN-WO-0007',
      productionPlanId: 3001,
      routingOperationId: 901,
      itemId: 5001,
      orderQty: 200,
      uomId: 11,
      workOrderTypeCode: EMERGENCY_WORK_ORDER_TYPE_CODE,
      statusCode: 'SYN_CONFIRMED',
      priorityNo: 1,
    } satisfies WorkOrder;

    expect(toHandoverTarget(workOrder)).toEqual(TARGET);
  });
});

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

  it('배포까지 가면 그 번호를 알린다', async () => {
    const result = await releaseAndSettle(stub());

    expect(result.current.releasedNo).toBe('SYN-WO-0007');
    expect(result.current.failure).toBeNull();
  });

  it('⛔ 같은 틱에 두 번 눌러도 한 번만 나간다', async () => {
    const stubbed = stub();
    await releaseAndSettle(stubbed, TARGET, 2);

    expect(stubbed.calls.filter((call) => call.path.endsWith(':release'))).toHaveLength(1);
  });

  it('⛔ 토큰을 못 얻으면 «보내지 못함» 이다 — 단언해도 되는 자리', async () => {
    const result = await releaseAndSettle(stub({ failDetail: true }));

    expect(result.current.failure).toEqual({ workOrderNo: 'SYN-WO-0007', step: 'notSent' });
  });

  it('⛔ 보낸 뒤 실패하면 «불명» 이다 — 안 됐다고 단언하지 않는다', async () => {
    const result = await releaseAndSettle(stub({ failRelease: true }));

    expect(result.current.failure).toEqual({ workOrderNo: 'SYN-WO-0007', step: 'unknown' });
    expect(result.current.releasedNo).toBeNull();
  });

  it('⛔ 다시 시도해도 같은 키로 나간다 — 이중 배포가 열리지 않게', async () => {
    const stubbed = stub({ failRelease: true });
    const { result } = renderHookWithProviders(() => useHandoverRelease(), {
      fetch: stubbed.fetch,
    });

    for (let attempt = 0; attempt < 2; attempt += 1) {
      act(() => {
        result.current.release(TARGET);
      });
      await waitFor(() => {
        expect(result.current.releasingId).toBeNull();
      });
    }

    const keys = stubbed.calls
      .filter((call) => call.path.endsWith(':release'))
      .map((call) => call.idempotencyKey);
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
  });

  it('⛔ 배포가 끝난 뒤에는 같은 W/O 라도 새 키로 나간다 — 끝난 키를 물려주지 않는다', async () => {
    const stubbed = stub();
    const { result } = renderHookWithProviders(() => useHandoverRelease(), {
      fetch: stubbed.fetch,
    });

    for (let attempt = 0; attempt < 2; attempt += 1) {
      act(() => {
        result.current.release(TARGET);
      });
      await waitFor(() => {
        expect(result.current.releasedNo).toBe('SYN-WO-0007');
      });
    }

    const keys = stubbed.calls
      .filter((call) => call.path.endsWith(':release'))
      .map((call) => call.idempotencyKey);
    expect(keys).toHaveLength(2);
    expect(keys[0]).not.toBe(keys[1]);
  });

  it('⛔ 수량을 읽을 수 없으면 아무것도 보내지 않는다', async () => {
    const stubbed = stub();
    await releaseAndSettle(stubbed, { ...TARGET, orderQty: 0 });

    expect(stubbed.calls).toHaveLength(0);
  });
});
