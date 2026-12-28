import { renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderHookWithProviders,
  type StubFetch,
  type StubRoute,
} from '../test/api-harness';
import { lifecycleBlockOf, lifecycleNoticeOf, useScannedLot } from './lots';
import { useServerReachable } from './online-status';

const SCANNED = '7770001118880002229901015554447777';

const lotRow = (lotId: number, lotNo: string) => ({
  lotId,
  lotNo,
  itemId: 1,
  lotTypeCode: 'MATERIAL',
  plantId: 1,
  initialQty: 120,
  uomId: 1,
  sourceTypeCode: 'RECEIPT',
  sourceId: 1,
  statusCode: 'ACTIVE',
});

const route = (pathname: string, body: unknown): StubRoute => ({
  match: (request) => new URL(request.url).pathname === pathname,
  respond: () => jsonResponse(body),
});

const capturingRoute = (pathname: string, body: unknown, seen: URL[]): StubRoute => ({
  match: (request) => new URL(request.url).pathname === pathname,
  respond: (request) => {
    seen.push(new URL(request.url));
    return jsonResponse(body);
  },
});

const page = { page: 0, size: 20, totalElements: 0, totalPages: 1 };

describe('스캔값으로 LOT 찾기 — 답을 기다리다 화면을 떠날 때', () => {
  it('묻던 요청을 끊고, 서버에 닿지 못한 것으로 적지 않는다', async () => {
    const seen: Request[] = [];
    const fetch: StubFetch = (request) => {
      seen.push(request);

      return new Promise<Response>((_, reject) => {
        request.signal.addEventListener(
          'abort',
          () => {
            reject(request.signal.reason as Error);
          },
          { once: true },
        );
      });
    };
    const lot = renderHookWithProviders(() => useScannedLot(SCANNED), { fetch });

    await waitFor(() => {
      expect(seen).toHaveLength(1);
    });
    expect(seen[0]?.signal.aborted).toBe(false);

    lot.unmount();

    await waitFor(() => {
      expect(seen[0]?.signal.aborted).toBe(true);
    });
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(renderHook(() => useServerReachable()).result.current).toBe(true);
  });
});

describe('스캔값으로 LOT 찾기', () => {
  it('정확 일치로 묻는다', async () => {
    const seen: URL[] = [];
    const fetch = createStubFetch([
      capturingRoute('/trace/lots', { items: [lotRow(4, SCANNED)], page }, seen),
    ]);

    const { result } = renderHookWithProviders(() => useScannedLot(SCANNED), { fetch });

    await waitFor(() => {
      expect(result.current.data?.lotId).toBe(4);
    });
    expect(seen[0]?.searchParams.get('lotNo')).toBe(SCANNED);
    expect(seen[0]?.searchParams.get('q')).toBeNull();
  });

  it('번호가 다른 줄이 와도 그것을 이 LOT으로 보지 않는다', async () => {
    const fetch = createStubFetch([
      route('/trace/lots', { items: [lotRow(7, `${SCANNED}9`)], page }),
    ]);

    const { result } = renderHookWithProviders(() => useScannedLot(SCANNED), { fetch });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(result.current.data).toBeNull();
  });

  it('일치하는 줄이 없으면 오류가 아니라 null이다', async () => {
    const fetch = createStubFetch([route('/trace/lots', { items: [], page })]);

    const { result } = renderHookWithProviders(() => useScannedLot(SCANNED), { fetch });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(result.current.data).toBeNull();
  });

  it('스캔하기 전에는 요청하지 않는다', () => {
    const fetch = createStubFetch([]);

    const { result } = renderHookWithProviders(() => useScannedLot(null), { fetch });

    expect(result.current.fetchStatus).toBe('idle');
  });

  it('조회가 실패하면 오류 상태가 된다', async () => {
    const fetch = createStubFetch([
      {
        match: (request) => new URL(request.url).pathname === '/trace/lots',
        respond: () => jsonResponse({ code: 'INTERNAL' }, { status: 500 }),
      },
    ]);

    const { result } = renderHookWithProviders(() => useScannedLot(SCANNED), { fetch });

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });
  });
});

describe('스캔값으로 LOT 찾기 — 늘 다시 묻기(omf-all-around#28)', () => {
  const rescan = async (alwaysFresh: boolean) => {
    const created = { value: false };
    let code: string | null = SCANNED;
    const fetch = createStubFetch([
      {
        match: (request) => new URL(request.url).pathname === '/trace/lots',
        respond: () => jsonResponse({ items: created.value ? [lotRow(9, SCANNED)] : [], page }),
      },
    ]);

    const { result, rerender } = renderHookWithProviders(
      () => useScannedLot(code, { alwaysFresh }),
      { fetch },
    );

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(result.current.data).toBeNull();

    created.value = true;
    code = null;
    rerender();
    code = SCANNED;
    rerender();

    return result;
  };

  it('⭐ 켜면 앞서 받은 「없음」을 믿지 않고 다시 물어 새로 생긴 LOT 을 찾는다', async () => {
    const result = await rescan(true);

    await waitFor(() => {
      expect(result.current.data?.lotId).toBe(9);
    });
  });

  it('끄면(기본) 30초 안에는 앞서 받은 값을 그대로 쓴다 — 다른 화면의 동작은 바꾸지 않는다', async () => {
    const result = await rescan(false);

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(result.current.data).toBeNull();
  });
});

describe('US1-6 대기 · 폐기 LOT 안내', () => {
  it('US1-6 생애 WAITING 은 「아직 입하되지 않은 LOT」', () => {
    expect(lifecycleBlockOf({ lifecycleStatusCode: 'WAITING' })).toBe('WAITING');
    expect(lifecycleNoticeOf({ lifecycleStatusCode: 'WAITING' })).toBe('아직 입하되지 않은 LOT');
  });

  it('US1-6 생애 VOIDED 는 「폐기된 LOT」', () => {
    expect(lifecycleBlockOf({ lifecycleStatusCode: 'VOIDED' })).toBe('VOIDED');
    expect(lifecycleNoticeOf({ lifecycleStatusCode: 'VOIDED' })).toBe('폐기된 LOT');
  });

  it('US1-6 생애 ACTIVE · 없음(이전 LOT · 제품 LOT)은 지금 그대로 — 안내하지 않는다', () => {
    expect(lifecycleNoticeOf({ lifecycleStatusCode: 'ACTIVE' })).toBeNull();
    expect(lifecycleNoticeOf({ lifecycleStatusCode: null })).toBeNull();
    expect(lifecycleNoticeOf({})).toBeNull();
    expect(lifecycleNoticeOf(null)).toBeNull();
  });

  it('US1-6 스캔해 찾은 대기 LOT 의 생애가 조회 결과에 그대로 실린다', async () => {
    const fetch = createStubFetch([
      route('/trace/lots', {
        items: [{ ...lotRow(12, SCANNED), lifecycleStatusCode: 'WAITING' }],
        page,
      }),
    ]);

    const { result } = renderHookWithProviders(() => useScannedLot(SCANNED), { fetch });

    await waitFor(() => {
      expect(result.current.data?.lotId).toBe(12);
    });
    expect(lifecycleNoticeOf(result.current.data)).toBe('아직 입하되지 않은 LOT');
  });
});

it('대체 LOT 조회는 정확 일치가 여러 개면 선택하지 않는다', async () => {
  const fetch = createStubFetch([
    route('/trace/lots', {
      items: [lotRow(4, SCANNED), lotRow(5, SCANNED)],
      page: { page: 1, size: 20, total: 2 },
    }),
  ]);
  const { result } = renderHookWithProviders(() => useScannedLot(SCANNED, { unique: true }), {
    fetch,
  });
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(result.current.data).toBeNull();
});
