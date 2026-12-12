import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { afterEach, describe, expect, it } from 'vitest';

import { refreshScreen } from './pop-screen-nav';

const clients: QueryClient[] = [];

afterEach(() => {
  for (const client of clients.splice(0)) client.clear();
});

describe('POP [새로고침] 대상(성능 점검 하-4)', () => {
  it('지금 화면에 걸린 조회만 다시 받고, 기준 자료(staleTime Infinity)와 다른 화면 캐시는 그대로 둔다', async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    clients.push(queryClient);
    const calls: string[] = [];
    const watch = (name: string, staleTime: number) => {
      const observer = new QueryObserver(queryClient, {
        queryKey: [name],
        staleTime,
        queryFn: () => {
          calls.push(name);
          return Promise.resolve(name);
        },
      });
      return observer.subscribe(() => undefined);
    };
    const stopList = watch('list', 30_000);
    const stopUnits = watch('units', Infinity);
    queryClient.setQueryData(['other-screen'], 'cached');
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
    calls.length = 0;

    await refreshScreen(queryClient);

    expect(calls).toEqual(['list']);
    expect(queryClient.getQueryState(['other-screen'])?.isInvalidated).toBe(false);
    expect(queryClient.getQueryState(['units'])?.isInvalidated).toBe(false);
    stopList();
    stopUnits();
  });
});
