// @vitest-environment jsdom

import { act, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { createStubFetch, jsonResponse, renderHookWithProviders } from '../../test/api-harness';
import { PARTNER_LABEL, partnerFixtures } from './fixtures';
import { usePartnerOptions } from './lookups';

const settle = async (): Promise<void> => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
};

const PARTNERS_PATH = '/mdm/partners';

const partnersFetch = (
  page: Partial<{ page: number; size: number; total: number }> = {},
): { fetch: ReturnType<typeof createStubFetch>; urls: URL[] } => {
  const urls: URL[] = [];
  const stub = createStubFetch([
    {
      match: (request: Request): boolean =>
        request.method === 'GET' && new URL(request.url).pathname === PARTNERS_PATH,
      respond: (): Response =>
        jsonResponse({
          items: partnerFixtures,
          page: { page: 1, size: 50, total: partnerFixtures.length, ...page },
        }),
    },
  ]);

  return {
    urls,
    fetch: async (request) => {
      urls.push(new URL(request.url));

      return stub(request);
    },
  };
};

describe('usePartnerOptions', () => {
  it('전표를 고르기 전에는 조회가 서지 않는다', async () => {
    const { fetch, urls } = partnersFetch();
    const { result } = renderHookWithProviders(() => usePartnerOptions(false), { fetch });

    await settle();

    expect(urls).toEqual([]);
    expect(result.current.isLoading).toBe(false);
  });

  it('고른 뒤에는 코드와 이름을 함께 낸다', async () => {
    const { fetch, urls } = partnersFetch();
    const { result } = renderHookWithProviders(() => usePartnerOptions(true), { fetch });

    await waitFor(() => {
      expect(result.current.entries.length).toBe(partnerFixtures.length);
    });

    expect(urls.map((url) => url.pathname)).toEqual([PARTNERS_PATH]);
    expect(result.current.entries[0]?.label).toBe(PARTNER_LABEL);
  });

  it('미사용 포함 조건을 싣지 않는다', async () => {
    const { fetch, urls } = partnersFetch();

    renderHookWithProviders(() => usePartnerOptions(true), { fetch });

    await waitFor(() => {
      expect(urls.length).toBe(1);
    });

    expect(urls[0]?.searchParams.has('includeInactive')).toBe(false);
  });
});
