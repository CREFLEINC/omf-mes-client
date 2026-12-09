import { waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { createStubFetch, jsonResponse, renderHookWithProviders } from '../../test/api-harness';
import { useClosableLots } from './queries';

/*
 * 한 쪽(100건)만 받으면 그 뒤의 입하는 목록에 없어 마감할 길이 없고, [전체 마감]도 보이는 것만 닫았다
 * (PDA 사용성 점검 3-8).
 */
describe('입하 마감 목록 조회', () => {
  it('100건이 넘으면 끝 쪽까지 이어 받는다', async () => {
    const seen: number[] = [];
    const { result } = renderHookWithProviders(() => useClosableLots(1), {
      fetch: createStubFetch([
        {
          match: (request) => new URL(request.url).pathname === '/logistics/inbound-lots',
          respond: (request) => {
            const at = Number(new URL(request.url).searchParams.get('page'));
            const from = (at - 1) * 100;
            seen.push(at);

            return jsonResponse({
              items: Array.from({ length: Math.max(0, Math.min(100, 130 - from)) }, (_, index) => ({
                inboundLotId: from + index + 1,
              })),
              page: { page: at, size: 100, total: 130 },
            });
          },
        },
      ]),
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(seen).toEqual([1, 2]);
    expect(result.current.data).toHaveLength(130);
  });

  it('빈 쪽이 오면 거기서 멈춘다', async () => {
    const seen: number[] = [];
    const { result } = renderHookWithProviders(() => useClosableLots(1), {
      fetch: createStubFetch([
        {
          match: (request) => new URL(request.url).pathname === '/logistics/inbound-lots',
          respond: (request) => {
            const at = Number(new URL(request.url).searchParams.get('page'));
            seen.push(at);

            return jsonResponse({
              items: at === 1 ? [{ inboundLotId: 1 }] : [],
              page: { page: at, size: 100, total: 500 },
            });
          },
        },
      ]),
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(seen).toEqual([1, 2]);
    expect(result.current.data).toHaveLength(1);
  });
});
