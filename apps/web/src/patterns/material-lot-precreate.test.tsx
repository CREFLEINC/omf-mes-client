import { waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { renderHookWithProviders, type StubFetch } from '../test/api-harness';
import { useMaterialLotPairs } from './material-lot-precreate';

describe('useMaterialLotPairs — 도우미 함수로 보내는 조회', () => {
  it('답을 기다리다 화면을 떠나면 보내 둔 요청을 끊는다', async () => {
    const seen: Request[] = [];
    const fetch: StubFetch = (request) => {
      seen.push(request);

      return new Promise<Response>((_, reject) => {
        request.signal.addEventListener(
          'abort',
          () => {
            reject(request.signal.reason as Error);
          },
          { once: true },
        );
      });
    };
    const pairs = renderHookWithProviders(
      () => useMaterialLotPairs({ plantId: 11, q: '', page: 1, size: 50 }),
      { fetch },
    );

    await waitFor(() => {
      expect(seen.map((request) => new URL(request.url).pathname)).toEqual([
        '/logistics/material-lot-pairs',
      ]);
    });
    expect(seen[0]?.signal.aborted).toBe(false);

    pairs.unmount();

    await waitFor(() => {
      expect(seen[0]?.signal.aborted).toBe(true);
    });
  });
});
