import { waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createStubFetch, jsonResponse, renderHookWithProviders } from '../test/api-harness';
import { pqcQueue, useLegacyOutboxDrain } from './pop-legacy-outbox';

/**
 * 없앤 PQC 제품 검사 화면이 단말에 남긴 확정을 마저 보낸다(omf-all-around#293). 생산 포장 큐는 서버가 포장(HU)
 * 경로를 걷어 내 보내지 않고 지운다(사용자 결정 2026-12-03).
 * 작업자는 이미 「저장했습니다」를 봤으므로, 보낼 수 있는 것은 보내고 기다려야 하는 것은 남긴다.
 */

const PQC_KEY = 'omf-mes.pqc-inspection.outbox';

const pqcBody = {
  inspectionRequestId: 1001,
  inspectedQty: 30,
  acceptedQty: 28,
  rejectedQty: 2,
  heldQty: 0,
  uomId: 10,
  inspectedAt: '2026-09-02T10:00:00+09:00',
  statusCode: 'CONFIRMED',
};
const pqcEntry = (key: string) => ({ idempotencyKey: key, workerNo: '900028', body: pqcBody });
const stored = (key: string): unknown => {
  const raw = globalThis.localStorage.getItem(key);

  return raw === null ? null : JSON.parse(raw);
};

const route = (path: string, respond: (request: Request) => Response, seen: Request[] = []) => ({
  match: (request: Request) => new URL(request.url).pathname === path,
  respond: (request: Request) => {
    seen.push(request);

    return respond(request);
  },
});

beforeEach(() => {
  globalThis.localStorage.clear();
});

afterEach(() => {
  globalThis.localStorage.clear();
  vi.restoreAllMocks();
});

describe('남은 큐의 모양 확인', () => {
  it('PQC 결과는 계약이 필수로 둔 칸이 갖춰져야 보낸다', () => {
    expect(pqcQueue.parse(pqcEntry('k-1'))).not.toBeNull();
    expect(pqcQueue.parse({ ...pqcEntry(''), idempotencyKey: '' })).toBeNull();
    expect(pqcQueue.parse({ ...pqcEntry('k-1'), workerNo: ' ' })).toBeNull();
    expect(
      pqcQueue.parse({ ...pqcEntry('k-1'), body: { ...pqcBody, inspectedAt: '' } }),
    ).toBeNull();
    expect(
      pqcQueue.parse({ ...pqcEntry('k-1'), body: { ...pqcBody, acceptedQty: '28' } }),
    ).toBeNull();
    expect(pqcQueue.parse('broken')).toBeNull();
  });
});

describe('useLegacyOutboxDrain — 단말에 남은 확정을 마저 보낸다', () => {
  it('같은 멱등 키·사번으로 보내고, 받아지면 큐를 지운다', async () => {
    const pqcSeen: Request[] = [];
    globalThis.localStorage.setItem(PQC_KEY, JSON.stringify([pqcEntry('k-1')]));

    renderHookWithProviders(() => useLegacyOutboxDrain(true), {
      fetch: createStubFetch([
        route(
          '/quality/inspection-results',
          () => jsonResponse({ inspectionResultId: 1 }, { status: 201 }),
          pqcSeen,
        ),
      ]),
    });

    await waitFor(() => {
      expect(stored(PQC_KEY)).toBeNull();
    });
    expect(pqcSeen[0]?.headers.get('Idempotency-Key')).toBe('k-1');
    expect(pqcSeen[0]?.headers.get('X-Worker-No')).toBe('900028');
  });

  it('서버가 잠시 못 받으면 그 건부터 남겨 두고 멈춘다', async () => {
    const seen: Request[] = [];
    globalThis.localStorage.setItem(PQC_KEY, JSON.stringify([pqcEntry('k-1'), pqcEntry('k-2')]));

    renderHookWithProviders(() => useLegacyOutboxDrain(true), {
      fetch: createStubFetch([
        route(
          '/quality/inspection-results',
          () => jsonResponse({ message: '잠시 뒤' }, { status: 503 }),
          seen,
        ),
      ]),
    });

    await waitFor(() => {
      expect(seen.length).toBeGreaterThan(0);
    });
    expect(seen).toHaveLength(1);
    expect(stored(PQC_KEY)).toEqual([pqcEntry('k-1'), pqcEntry('k-2')]);
  });

  it('인증이 막힌 건(401)은 내리지 않고 남기되 뒤의 건은 보낸다', async () => {
    const seen: Request[] = [];
    globalThis.localStorage.setItem(PQC_KEY, JSON.stringify([pqcEntry('k-1'), pqcEntry('k-2')]));

    renderHookWithProviders(() => useLegacyOutboxDrain(true), {
      fetch: createStubFetch([
        route(
          '/quality/inspection-results',
          (request) =>
            request.headers.get('Idempotency-Key') === 'k-1'
              ? jsonResponse({ message: '인증' }, { status: 401 })
              : jsonResponse({ inspectionResultId: 2 }, { status: 201 }),
          seen,
        ),
      ]),
    });

    await waitFor(() => {
      expect(stored(PQC_KEY)).toEqual([pqcEntry('k-1')]);
    });
    expect(seen.map((each) => each.headers.get('Idempotency-Key'))).toEqual(['k-1', 'k-2']);
  });

  it('서버가 거부한 건은 내리고 다음 건을 보낸다', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const seen: Request[] = [];
    globalThis.localStorage.setItem(PQC_KEY, JSON.stringify([pqcEntry('k-1'), pqcEntry('k-2')]));

    renderHookWithProviders(() => useLegacyOutboxDrain(true), {
      fetch: createStubFetch([
        route(
          '/quality/inspection-results',
          (request) =>
            request.headers.get('Idempotency-Key') === 'k-1'
              ? jsonResponse(
                  { code: 'STATE_LOCKED', message: '이미 확정', errors: [] },
                  { status: 409 },
                )
              : jsonResponse({ inspectionResultId: 2 }, { status: 201 }),
          seen,
        ),
      ]),
    });

    await waitFor(() => {
      expect(stored(PQC_KEY)).toBeNull();
    });
    expect(seen.map((each) => each.headers.get('Idempotency-Key'))).toEqual(['k-1', 'k-2']);
  });

  it('단말 등록 전에는 보내지 않는다', async () => {
    const seen: Request[] = [];
    globalThis.localStorage.setItem(PQC_KEY, JSON.stringify([pqcEntry('k-1')]));

    renderHookWithProviders(() => useLegacyOutboxDrain(false), {
      fetch: createStubFetch([
        route('/quality/inspection-results', () => jsonResponse({}, { status: 201 }), seen),
      ]),
    });

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(seen).toHaveLength(0);
    expect(stored(PQC_KEY)).toEqual([pqcEntry('k-1')]);
  });

  /* ⛔ 보낼 곳이 없어진 큐는 저장소에 영영 남는다 — 단말 등록과 상관없이 지운다(사용자 결정 2026-12-03). */
  it('생산 포장 큐는 보내지 않고 지운다', async () => {
    const seen: Request[] = [];
    globalThis.localStorage.setItem(
      'omf-mes.packing-work.outbox',
      JSON.stringify([{ idempotencyKey: 'p-1', workerNo: '900028' }]),
    );

    renderHookWithProviders(() => useLegacyOutboxDrain(false), {
      fetch: createStubFetch([route('/inventory/handling-units', () => jsonResponse({}), seen)]),
    });

    await waitFor(() => {
      expect(stored('omf-mes.packing-work.outbox')).toBeNull();
    });
    expect(seen).toHaveLength(0);
  });
});
