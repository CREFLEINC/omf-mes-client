import { waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { jsonResponse, renderHookWithProviders, type StubFetch } from '../../test/api-harness';
import { useItemLookup, useUomLookup } from './lookups';
import { useDispositionDecisions, useNonconformanceDetail } from './queries';

const collecting = (): { urls: string[]; fetch: StubFetch } => {
  const urls: string[] = [];
  const fetch: StubFetch = async (request) => {
    urls.push(new URL(request.url).pathname);
    return jsonResponse({ items: [], page: { page: 1, size: 50, total: 0 } });
  };

  return { urls, fetch };
};

describe('고르기 전 조회를 열지 않는다', () => {
  it('⛔ 부적합을 고르기 전에는 상세·판정 이력 요청을 만들지 않는다 — /0 요청도 없다', () => {
    const { urls, fetch } = collecting();

    const { result } = renderHookWithProviders(
      () => ({
        detail: useNonconformanceDetail(null),
        decisions: useDispositionDecisions(null),
      }),
      { fetch },
    );

    expect(result.current.detail.fetchStatus).toBe('idle');
    expect(result.current.decisions.fetchStatus).toBe('idle');
    expect(urls).toEqual([]);
  });

  it('고르면 그 식별자의 경로를 부른다', async () => {
    const { urls, fetch } = collecting();

    renderHookWithProviders(
      () => ({
        detail: useNonconformanceDetail(41),
        decisions: useDispositionDecisions(41),
      }),
      { fetch },
    );

    await waitFor(() => {
      expect(urls).toContain('/quality/nonconformances/41');
      expect(urls).toContain('/quality/nonconformances/41/disposition-decisions');
    });
  });
});

describe('참조 이름 조회', () => {
  it('미사용까지 함께 받는다 — 이름을 못 찾은 값이 「알 수 없음」으로 남지 않게 한다', async () => {
    const urls: string[] = [];
    const fetch: StubFetch = async (request) => {
      urls.push(request.url);
      return jsonResponse({ items: [], page: { page: 1, size: 50, total: 0 } });
    };

    renderHookWithProviders(() => ({ items: useItemLookup(), uoms: useUomLookup() }), { fetch });

    await waitFor(() => {
      expect(urls.some((url) => url.includes('/mdm/items?includeInactive=true'))).toBe(true);
      expect(urls.some((url) => url.includes('/mdm/uoms?includeInactive=true'))).toBe(true);
    });
  });
});
