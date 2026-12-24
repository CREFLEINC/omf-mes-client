// @vitest-environment jsdom

import { describe, expect, it } from 'vitest';

import { createStubFetch, jsonResponse, renderHookWithProviders } from '../../test/api-harness';
import { confirmedRound, draftRound, reinspectionRound, roundsResponse } from './fixtures';
import { useInspectionRequestDetail } from './queries';

const roundsRoute = (items = [draftRound], capture?: (url: URL) => void) => ({
  match: (request: Request) => new URL(request.url).pathname === '/quality/inspection-results',
  respond: (request: Request) => {
    capture?.(new URL(request.url));
    return jsonResponse(roundsResponse(items));
  },
});

describe('useInspectionRequestDetail', () => {
  it('고르기 전에는 부르지 않는다 — 부를 대상이 없다', () => {
    const { result } = renderHookWithProviders(() => useInspectionRequestDetail(null), {
      fetch: createStubFetch([]),
    });

    expect(result.current.fetchStatus).toBe('idle');
  });
});
