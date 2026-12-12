import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';
import { useState, type ReactNode } from 'react';
import { beforeEach, describe, expect, it } from 'vitest';

import { noteServerAnswered, noteServerSilent } from './online-status';
import { useRefetchOnRegain } from './refetch-on-regain';

const Watcher = ({ children }: { children: ReactNode }) => {
  useRefetchOnRegain();

  return children;
};

const Probe = ({ ask }: { ask: () => Promise<string> }) => {
  const query = useQuery({ queryKey: ['probe'], queryFn: ask, retry: 0 });

  return <p>{query.isError ? '못 받았습니다' : (query.data ?? '받는 중')}</p>;
};

const Stage = ({ ask, hide }: { ask: () => Promise<string>; hide: (go: () => void) => void }) => {
  const [shown, setShown] = useState(true);

  hide(() => {
    setShown(false);
  });

  return shown ? <Probe ask={ask} /> : <p>떠났습니다</p>;
};

const newClient = () =>
  new QueryClient({ defaultOptions: { queries: { retry: 0, networkMode: 'always' } } });

const settle = async () => {
  await act(async () => {
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
};

describe('다시 닿기 시작할 때', () => {
  beforeEach(() => {
    noteServerAnswered();
  });

  it('실패한 채로 멈춘 조회를 다시 받는다', async () => {
    let asked = 0;

    const ask = async () => {
      asked += 1;

      if (asked === 1) {
        throw new TypeError('Failed to fetch');
      }

      return '도착 L1-STG';
    };

    noteServerSilent();
    render(
      <QueryClientProvider client={newClient()}>
        <Watcher>
          <Probe ask={ask} />
        </Watcher>
      </QueryClientProvider>,
    );
    await settle();

    expect(await screen.findByText('못 받았습니다')).toBeTruthy();

    await act(async () => {
      noteServerAnswered();
      await settle();
    });

    expect(await screen.findByText('도착 L1-STG')).toBeTruthy();
    expect(asked).toBe(2);
  });

  it('화면에 없는 조회는 다시 부르지 않는다', async () => {
    let asked = 0;
    let leave = () => {};

    const ask = async () => {
      asked += 1;
      throw new TypeError('Failed to fetch');
    };

    noteServerSilent();
    render(
      <QueryClientProvider client={newClient()}>
        <Watcher>
          <Stage
            ask={ask}
            hide={(go) => {
              leave = go;
            }}
          />
        </Watcher>
      </QueryClientProvider>,
    );
    await settle();

    expect(await screen.findByText('못 받았습니다')).toBeTruthy();
    expect(asked).toBe(1);

    await act(async () => {
      leave();
      await settle();
    });
    expect(await screen.findByText('떠났습니다')).toBeTruthy();

    await act(async () => {
      noteServerAnswered();
      await settle();
    });

    expect(asked).toBe(1);
  });

  it('성공해 있던 조회는 다시 부르지 않는다', async () => {
    let asked = 0;

    const ask = async () => {
      asked += 1;
      return '도착 L1-STG';
    };

    render(
      <QueryClientProvider client={newClient()}>
        <Watcher>
          <Probe ask={ask} />
        </Watcher>
      </QueryClientProvider>,
    );
    await settle();

    expect(await screen.findByText('도착 L1-STG')).toBeTruthy();

    await act(async () => {
      noteServerSilent();
      noteServerAnswered();
      await settle();
    });

    expect(asked).toBe(1);
  });
});
