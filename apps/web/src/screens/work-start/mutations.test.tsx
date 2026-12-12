import { act, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { jsonResponse, renderHookWithProviders } from '../../test/api-harness';
import { toResumeBody, useResumeWork } from './mutations';

const WORK_SESSION_ID = 9801;
const WORKER_NO = '3391';
const OCCURRED_AT = '2026-09-02T11:20:00+09:00';

describe('재개 — 세션 사건 적재', () => {
  it('열려 있는 세션의 사건 경로로 간다', async () => {
    const seen: { url: string; method: string; body: unknown; workerNo: string | null }[] = [];

    const { result } = renderHookWithProviders(
      () =>
        useResumeWork({ workSessionId: WORK_SESSION_ID, workerNo: WORKER_NO, onSuccess: vi.fn() }),
      {
        fetch: async (request) => {
          seen.push({
            url: new URL(request.url).pathname,
            method: request.method,
            body: await request.clone().json(),
            workerNo: request.headers.get('X-Worker-No'),
          });

          return jsonResponse({ workSessionEventId: 1 }, { status: 201 });
        },
      },
    );

    act(() => {
      result.current.write(toResumeBody(OCCURRED_AT));
    });

    await waitFor(() => {
      expect(seen).toHaveLength(1);
    });

    const sent = seen[0];
    if (sent === undefined) throw new Error('요청이 기록되지 않았습니다.');

    expect(sent.method).toBe('POST');
    expect(sent.url).toBe(`/production/work-sessions/${String(WORK_SESSION_ID)}/events`);
    expect(sent.url).not.toContain(':resume');
    expect(sent.workerNo).toBe(WORKER_NO);
  });

  it('재개할 세션을 모르면 아무 요청도 내보내지 않는다', async () => {
    const seen: string[] = [];

    const { result } = renderHookWithProviders(
      () => useResumeWork({ workSessionId: null, workerNo: WORKER_NO, onSuccess: vi.fn() }),
      {
        fetch: async (request) => {
          seen.push(new URL(request.url).pathname);

          return jsonResponse({ workSessionEventId: 1 }, { status: 201 });
        },
      },
    );

    act(() => {
      result.current.write(toResumeBody(OCCURRED_AT));
    });

    await waitFor(() => {
      expect(result.current.error).not.toBeNull();
    });

    expect(seen).toHaveLength(0);
    expect(result.current.error?.kind).not.toBe('network');
  });

  it('RESUME 을 사유 없이 싣는다', () => {
    const body = toResumeBody(OCCURRED_AT);

    expect(body.eventTypeCode).toBe('RESUME');
    expect(body.occurredAt).toBe(OCCURRED_AT);
    expect(body).not.toHaveProperty('reasonCode');
  });
});
