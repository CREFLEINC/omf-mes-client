import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';

import { fetchQueryPastCancel } from './fetch-query-past-cancel';

const KEY = ['balances', 'whole'] as const;

const newClient = (): QueryClient =>
  new QueryClient({ defaultOptions: { queries: { retry: false, networkMode: 'always' } } });

const screenQueryThatNeverAnswers = (
  queryClient: QueryClient,
): { leave: () => void; aborted: () => boolean } => {
  let signalSeen: AbortSignal | null = null;
  const observer = new QueryObserver(queryClient, {
    queryKey: KEY,
    queryFn: ({ signal }) => {
      signalSeen = signal;

      return new Promise<string>(() => undefined);
    },
  });
  const leave = observer.subscribe(() => undefined);

  return { leave, aborted: () => (signalSeen as AbortSignal | null)?.aborted === true };
};

describe('fetchQueryPastCancel — 화면 조회가 끊겨도 저장 흐름의 조회는 끝까지 간다', () => {
  it('함께 기다리던 화면 조회가 화면을 떠나 끊기면 스스로 다시 물어 답을 받는다', async () => {
    const queryClient = newClient();
    const screenQuery = screenQueryThatNeverAnswers(queryClient);
    let asked = 0;

    const fresh = fetchQueryPastCancel(queryClient, {
      queryKey: KEY,
      staleTime: 0,
      queryFn: () => {
        asked += 1;

        return Promise.resolve('fresh');
      },
    });
    screenQuery.leave();

    await expect(fresh).resolves.toBe('fresh');
    expect(screenQuery.aborted()).toBe(true);
    expect(asked).toBe(1);
  });

  it('그냥 fetchQuery 였다면 같은 상황에서 취소 오류로 끝난다', async () => {
    const queryClient = newClient();
    const screenQuery = screenQueryThatNeverAnswers(queryClient);

    const fresh = queryClient.fetchQuery({
      queryKey: KEY,
      staleTime: 0,
      queryFn: () => Promise.resolve('fresh'),
    });
    screenQuery.leave();

    await expect(fresh).rejects.toMatchObject({ revert: true });
  });

  it('취소가 아닌 실패는 다시 묻지 않고 그대로 올린다', async () => {
    const queryClient = newClient();
    let asked = 0;

    const fresh = fetchQueryPastCancel(queryClient, {
      queryKey: KEY,
      queryFn: () => {
        asked += 1;

        return Promise.reject(new Error('server said no'));
      },
    });

    await expect(fresh).rejects.toThrow('server said no');
    expect(asked).toBe(1);
  });
});
