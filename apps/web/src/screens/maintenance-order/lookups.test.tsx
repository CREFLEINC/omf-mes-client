import { waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { jsonResponse, renderHookWithProviders, type StubFetch } from '../../test/api-harness';
import { useUserOptions } from './lookups';

const SERVER_DEFAULT_SIZE = 50;
const USER_COUNT = 230;

const USERS = Array.from({ length: USER_COUNT }, (_, index) => ({
  appUserId: 7000 + index,
  loginId: `syn.user.${String(index).padStart(3, '0')}`,
  userName: `합성 사용자 ${String(index)}`,
  statusCode: 'ACTIVE',
}));

const pagedUsers: StubFetch = async (request) => {
  const params = new URL(request.url).searchParams;
  const page = Number(params.get('page') ?? '1');
  const size = Number(params.get('size') ?? String(SERVER_DEFAULT_SIZE));
  const start = (page - 1) * size;

  return jsonResponse({
    items: USERS.slice(start, start + size),
    page: { page, size, total: USER_COUNT },
  });
};

describe('useUserOptions — 사용자가 한 쪽을 넘는 사업장', () => {
  it('다음 쪽까지 읽어 뒤쪽 사용자도 담당자로 고를 수 있다', async () => {
    const { result } = renderHookWithProviders(() => useUserOptions(), { fetch: pagedUsers });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.entries).toHaveLength(USER_COUNT);
    expect(result.current.entries.at(-1)?.value).toBe(String(7000 + USER_COUNT - 1));
    expect(result.current.truncated).toBe(false);
  });
});
