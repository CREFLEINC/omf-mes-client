// @vitest-environment jsdom

import { waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderHookWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { locationFixtures, lotFixtures } from './fixtures';
import { LOT_PAGE_SIZE, useLocationLookup, useLotLookup } from './lookups';

const listBody = (items: unknown[]) => ({
  items,
  page: { page: 1, size: 50, total: items.length },
});

const route = (pathname: string, items: unknown[]): StubRoute => ({
  match: (request) => request.method === 'GET' && new URL(request.url).pathname === pathname,
  respond: () => jsonResponse(listBody(items)),
});

const recordingFetch = (
  routes: StubRoute[],
): { fetch: (request: Request) => Promise<Response>; urls: URL[] } => {
  const urls: URL[] = [];
  const stub = createStubFetch(routes);

  return {
    fetch: async (request) => {
      urls.push(new URL(request.url));

      return stub(request);
    },
    urls,
  };
};

describe('useLocationLookup', () => {
  it('대상 창고를 알기 전에는 요청이 나가지 않는다', async () => {
    const { fetch, urls } = recordingFetch([route('/mdm/locations', locationFixtures)]);
    const { result } = renderHookWithProviders(() => useLocationLookup(null), { fetch });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(urls).toHaveLength(0);
  });

  it('창고를 알면 그 창고로 좁혀 부른다', async () => {
    const { fetch, urls } = recordingFetch([route('/mdm/locations', locationFixtures)]);
    const { result } = renderHookWithProviders(() => useLocationLookup(9201), { fetch });

    await waitFor(() => {
      expect(result.current.entries).toHaveLength(2);
    });

    expect(urls[0]?.searchParams.get('warehouseId')).toBe('9201');
    expect(urls[0]?.searchParams.get('includeInactive')).toBe('true');
  });
});

describe('useLotLookup', () => {
  it('품목마다 한 번씩만 부른다', async () => {
    const { fetch, urls } = recordingFetch([route('/trace/lots', lotFixtures)]);
    const { result } = renderHookWithProviders(() => useLotLookup([9501, 9501, 9502], true), {
      fetch,
    });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(urls.map((url) => url.searchParams.get('itemId'))).toEqual(['9501', '9502']);
  });

  it('아직 부를 때가 아니면 요청이 나가지 않는다', async () => {
    const { fetch, urls } = recordingFetch([route('/trace/lots', lotFixtures)]);
    const { result } = renderHookWithProviders(() => useLotLookup([9501], false), { fetch });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(urls).toHaveLength(0);
  });

  it('쪽 크기를 실어 부른다', async () => {
    const { fetch, urls } = recordingFetch([route('/trace/lots', lotFixtures)]);
    const { result } = renderHookWithProviders(() => useLotLookup([9501], true), { fetch });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(urls[0]?.searchParams.get('size')).toBe(String(LOT_PAGE_SIZE));
  });
});
