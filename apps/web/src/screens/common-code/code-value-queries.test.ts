// @vitest-environment jsdom

import { describe, expect, it } from 'vitest';

import { createStubFetch, jsonResponse, renderHookWithProviders } from '../../test/api-harness';
import { useCodeValueList } from './code-value-queries';
import { codeValueFixtures } from './fixtures';

const listRoute = {
  match: (request: Request) =>
    request.method === 'GET' && new URL(request.url).pathname === '/mdm/code-values',
  respond: () => jsonResponse({ items: codeValueFixtures, page: { page: 1, size: 50, total: 3 } }),
};

describe('useCodeValueList', () => {
  it('코드그룹을 고르기 전에는 조회를 시작하지 않는다', () => {
    const { result } = renderHookWithProviders(() => useCodeValueList(null, false, 1), {
      fetch: createStubFetch([listRoute]),
    });

    expect(result.current.fetchStatus).toBe('idle');
    expect(result.current.isError).toBe(false);
  });
});
