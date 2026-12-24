// @vitest-environment jsdom

import { waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderHookWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { reasonCodeValueFixtures, reasonGroupFixtures } from './fixtures';
import { ADJUST_REASON_GROUP_CODE, useAdjustReasonLookup } from './reason-options';

const CODE_GROUPS_PATH = '/mdm/code-groups';
const CODE_VALUES_PATH = '/mdm/code-values';

const listBody = (items: unknown[], total = items.length) => ({
  items,
  page: { page: 1, size: 50, total },
});

const route = (pathname: string, items: unknown[], total?: number): StubRoute => ({
  match: (request) => request.method === 'GET' && new URL(request.url).pathname === pathname,
  respond: () => jsonResponse(listBody(items, total)),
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

const defaultRoutes = (values = reasonCodeValueFixtures): StubRoute[] => [
  route(CODE_GROUPS_PATH, reasonGroupFixtures),
  route(CODE_VALUES_PATH, values),
];

describe('useAdjustReasonLookup — 조회', () => {
  it('그룹코드로 좁혀 그룹을 찾고 그 번호로 코드값을 부른다', async () => {
    const { fetch, urls } = recordingFetch(defaultRoutes());
    const { result } = renderHookWithProviders(() => useAdjustReasonLookup(), { fetch });

    await waitFor(() => {
      expect(result.current.entries).toHaveLength(2);
    });

    const groupUrl = urls.find((url) => url.pathname === CODE_GROUPS_PATH);
    const valueUrl = urls.find((url) => url.pathname === CODE_VALUES_PATH);

    expect(groupUrl?.searchParams.get('q')).toBe(ADJUST_REASON_GROUP_CODE);
    expect(groupUrl?.searchParams.get('includeInactive')).toBe('true');
    expect(valueUrl?.searchParams.get('codeGroupId')).toBe('9901');
  });

  it('코드값은 미사용 포함을 켜지 않는다 — 이름을 푸는 자리가 아니다', async () => {
    const { fetch, urls } = recordingFetch(defaultRoutes());
    const { result } = renderHookWithProviders(() => useAdjustReasonLookup(), { fetch });

    await waitFor(() => {
      expect(result.current.entries).toHaveLength(2);
    });

    expect(
      urls.find((url) => url.pathname === CODE_VALUES_PATH)?.searchParams.get('includeInactive'),
    ).toBeNull();
  });

  it('그룹을 못 찾으면 코드값을 부르지 않는다', async () => {
    const { fetch, urls } = recordingFetch([
      route(CODE_GROUPS_PATH, []),
      route(CODE_VALUES_PATH, reasonCodeValueFixtures),
    ]);
    const { result } = renderHookWithProviders(() => useAdjustReasonLookup(), { fetch });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(urls.filter((url) => url.pathname === CODE_VALUES_PATH)).toEqual([]);
    expect(result.current.entries).toEqual([]);
    expect(result.current.isError).toBe(false);
  });
});

describe('useAdjustReasonLookup — 실패와 잘림', () => {
  it('다시 시도하면 두 조회가 함께 다시 나간다', async () => {
    const { fetch, urls } = recordingFetch(defaultRoutes());
    const { result } = renderHookWithProviders(() => useAdjustReasonLookup(), { fetch });

    await waitFor(() => {
      expect(result.current.entries).toHaveLength(2);
    });

    result.current.refetch();

    await waitFor(() => {
      expect(urls.filter((url) => url.pathname === CODE_GROUPS_PATH)).toHaveLength(2);
    });

    await waitFor(() => {
      expect(urls.filter((url) => url.pathname === CODE_VALUES_PATH)).toHaveLength(2);
    });
  });
});
