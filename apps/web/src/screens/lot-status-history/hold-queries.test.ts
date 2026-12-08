import type { components } from '@omf-mes/api-client';
import { waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderHookWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { useLotHolds, useLotTimeline } from './queries';

const HOLDS_PATH = '/quality/lot-holds';
const EVENTS_PATH = '/quality/lot-hold-events';
const STATUS_EVENTS_PATH = '/trace/lot-status-events';

const route = (path: string, body: unknown): StubRoute => ({
  match: (request) => request.method === 'GET' && new URL(request.url).pathname === path,
  respond: () => jsonResponse(body),
});

const hold = (lotHoldId: number, statusCode: string): components['schemas']['LotHold'] => ({
  lotHoldId,
  lotId: 404,
  lotNo: 'SAMPLE-LOT-001',
  reasonCode: 'SAMPLE_REASON',
  statusCode,
  heldAt: '2026-08-01T09:00:00+09:00',
  ...(statusCode === 'SAMPLE_RELEASED' ? { releasedAt: '2026-08-03T10:00:00+09:00' } : {}),
});

const page = { page: 1, size: 50, total: 2 };

describe('선택 LOT 보류 문서 hook', () => {
  it('LOT을 선택하지 않으면 요청하지 않는다', async () => {
    const urls: URL[] = [];
    const { result } = renderHookWithProviders(() => useLotHolds(null), {
      fetch: async (request) => {
        urls.push(new URL(request.url));
        return jsonResponse({});
      },
    });

    await waitFor(() => expect(result.current.fetchStatus).toBe('idle'));
    expect(urls).toHaveLength(0);
  });

  it('open=false로 열린 건과 해제 건을 함께 받고 후처리로 거르지 않는다', async () => {
    const urls: URL[] = [];
    const stub = createStubFetch([
      route(HOLDS_PATH, {
        items: [hold(701, 'SAMPLE_OPEN'), hold(702, 'SAMPLE_RELEASED')],
        page,
      }),
    ]);
    const { result } = renderHookWithProviders(() => useLotHolds(404, 2), {
      fetch: async (request) => {
        urls.push(new URL(request.url));
        return stub(request);
      },
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(urls[0]?.searchParams.get('lotId')).toBe('404');
    expect(urls[0]?.searchParams.get('open')).toBe('false');
    expect(urls[0]?.searchParams.get('page')).toBe('2');
    expect(result.current.data?.rows.map((row) => row.holdStatusCode)).toEqual([
      'SAMPLE_OPEN',
      'SAMPLE_RELEASED',
    ]);
    expect(result.current.data?.page).toEqual(page);
  });
});

const holdEvent = (
  overrides: Partial<components['schemas']['LotHoldEvent']> = {},
): components['schemas']['LotHoldEvent'] => ({
  lotHoldId: 701,
  eventTypeCode: 'HELD',
  occurredAt: '2026-08-02T11:00:00+09:00',
  lotId: 404,
  lotNo: 'SAMPLE-LOT-001',
  actorId: 505,
  actorName: '합성 담당자',
  ...overrides,
});

const statusEvent = (
  overrides: Partial<components['schemas']['LotStatusHistoryEvent']> = {},
): components['schemas']['LotStatusHistoryEvent'] => ({
  lotStatusHistoryId: 901,
  lotId: 404,
  lotNo: 'SAMPLE-LOT-001',
  fromStatusCode: 'SAMPLE_PENDING',
  toStatusCode: 'SAMPLE_NORMAL',
  transitionCode: 'C4',
  changedBy: 505,
  changedAt: '2026-08-02T12:00:00+09:00',
  ...overrides,
});

describe('LOT 이력 hook — 보류 사건과 상태 변경을 합친다', () => {
  it('보류 사건이 한 쪽을 넘으면 끝까지 넘겨 읽는다', async () => {
    const urls: URL[] = [];
    const { result } = renderHookWithProviders(() => useLotTimeline(404), {
      fetch: async (request) => {
        const url = new URL(request.url);
        urls.push(url);
        if (url.pathname === STATUS_EVENTS_PATH) return jsonResponse({ items: [] });
        const pageNo = Number(url.searchParams.get('page'));
        return jsonResponse({
          items: [holdEvent({ lotHoldId: 700 + pageNo })],
          page: { page: pageNo, size: 1, total: 2 },
        });
      },
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(
      urls
        .filter(({ pathname }) => pathname === EVENTS_PATH)
        .map((url) => url.searchParams.get('page')),
    ).toEqual(['1', '2']);
    expect(result.current.data?.entries).toHaveLength(2);
  });

  it('같은 시각의 사건은 서버처럼 식별자 큰 것이 위다(문자 비교가 아니다)', async () => {
    const stub = createStubFetch([
      route(EVENTS_PATH, { items: [], page: { page: 1, size: 200, total: 0 } }),
      route(STATUS_EVENTS_PATH, {
        items: [statusEvent({ lotStatusHistoryId: 9 }), statusEvent({ lotStatusHistoryId: 10 })],
      }),
    ]);
    const { result } = renderHookWithProviders(() => useLotTimeline(404), { fetch: stub });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.entries.map((entry) => entry.key)).toEqual([
      'status:10',
      'status:9',
    ]);
  });

  /*
   * 탭 통합(2026-12-08) — 합격 판정 한 번이 「보류 해제」와 「상태 변경」 두 줄로 보이던 것을 한 줄로. 서버가 두 기록을 같은
   * 시각(밀리초까지)으로 남긴다. 짝이 없는 보류(LOT 등록 때 걸린 수입검사 대기)는 제 줄로 남는다.
   */
  it('같은 LOT · 같은 시각의 보류 사건은 상태 변경 줄이 품고, 짝 없는 보류는 제 줄로 남는다', async () => {
    const stub = createStubFetch([
      route(EVENTS_PATH, {
        items: [
          holdEvent({ eventTypeCode: 'RELEASED', occurredAt: '2026-12-01T11:48:23.208Z' }),
          holdEvent({ occurredAt: '2026-11-30T05:51:00.000Z' }),
        ],
        page: { page: 1, size: 200, total: 2 },
      }),
      route(STATUS_EVENTS_PATH, {
        /* 같은 순간을 다른 표기(+09:00)로 받아도 짝짓는다. */
        items: [statusEvent({ changedAt: '2026-12-01T20:48:23.208+09:00' })],
      }),
    ]);
    const { result } = renderHookWithProviders(() => useLotTimeline(404), { fetch: stub });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    const entries = result.current.data?.entries ?? [];
    expect(entries.map((entry) => entry.key)).toEqual([
      'status:901',
      'hold:701:HELD:2026-11-30T05:51:00.000Z',
    ]);
    const [merged] = entries;
    expect(merged?.kind === 'status' ? merged.holds.map((item) => item.eventTypeCode) : []).toEqual(
      ['RELEASED'],
    );
  });

  it('다른 LOT 의 같은 시각 보류 사건은 품지 않는다', async () => {
    const stub = createStubFetch([
      route(EVENTS_PATH, {
        items: [holdEvent({ lotId: 405, occurredAt: '2026-08-02T12:00:00+09:00' })],
        page: { page: 1, size: 200, total: 1 },
      }),
      route(STATUS_EVENTS_PATH, {
        items: [statusEvent({ changedAt: '2026-08-02T12:00:00+09:00' })],
      }),
    ]);
    const { result } = renderHookWithProviders(() => useLotTimeline(404), { fetch: stub });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.entries.map((entry) => entry.kind)).toEqual(['status', 'hold']);
  });

  it('LOT 상세는 그 LOT 의 두 이력을 LOT id 로 부른다', async () => {
    const urls: URL[] = [];
    const stub = createStubFetch([
      route(EVENTS_PATH, { items: [holdEvent()], page: { page: 1, size: 200, total: 1 } }),
      route(STATUS_EVENTS_PATH, { items: [statusEvent()] }),
    ]);
    const { result } = renderHookWithProviders(() => useLotTimeline(404), {
      fetch: async (request) => {
        urls.push(new URL(request.url));
        return stub(request);
      },
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    for (const path of [EVENTS_PATH, STATUS_EVENTS_PATH]) {
      const url = urls.find(({ pathname }) => pathname === path);
      expect(url?.searchParams.get('lotId')).toBe('404');
      expect(url?.searchParams.get('occurredFrom')).toBe('2000-01-01T00:00:00Z');
      expect(url?.searchParams.get('occurredTo')).not.toBeNull();
    }
    expect(result.current.data?.entries.map((entry) => entry.kind)).toEqual(['status', 'hold']);
  });
});
