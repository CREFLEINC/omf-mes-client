import { messages } from '@omf-mes/i18n';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { Outlet, RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { appRoutes } from '../routes';
import { AppCrash, ScreenError } from './screen-error';

const t = messages.httpError;

interface Row {
  name: string;
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

const renderShell = (Screen: () => ReactNode) => {
  const router = createMemoryRouter(
    [
      {
        path: '/',
        element: (
          <div>
            <header>앱바</header>
            <Outlet />
          </div>
        ),
        errorElement: <AppCrash />,
        children: [
          { path: 'screens', element: <p>홈 화면</p>, errorElement: <ScreenError /> },
          { path: 'putaway', element: <Screen />, errorElement: <ScreenError /> },
        ],
      },
    ],
    { initialEntries: ['/putaway'] },
  );
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: 30_000 } },
  });

  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
};

describe('PDA 오류 화면', () => {
  it('화면이 예외를 내도 앱바는 남고, 다시 시도하면 서버에 다시 물어 화면이 돌아온다', async () => {
    const load = vi
      .fn<() => Promise<Row[]>>()
      .mockResolvedValueOnce([null as unknown as Row])
      .mockResolvedValueOnce([{ name: '적치 대기 LOT' }]);
    const Screen = () => {
      const { data } = useQuery({ queryKey: ['rows'], queryFn: load });

      return <p>{data === undefined ? '불러오는 중' : data.map((row) => row.name).join(',')}</p>;
    };

    renderShell(Screen);

    expect(await screen.findByRole('alert')).toHaveTextContent(t.screenTitle);
    expect(screen.getByText('앱바')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: messages.common.retry }));

    expect(await screen.findByText('적치 대기 LOT')).toBeInTheDocument();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('계속 깨지는 화면에서는 홈으로 나갈 수 있다', async () => {
    const Screen = (): never => {
      throw new Error('boom');
    };

    renderShell(Screen);
    await userEvent.click(await screen.findByRole('button', { name: t.screenHome }));

    expect(await screen.findByText('홈 화면')).toBeInTheDocument();
  });

  it('모든 화면 경로에 오류 화면이 붙어 있다', () => {
    const [root] = appRoutes;
    const screens = root?.children ?? [];

    expect(root?.errorElement).toBeDefined();
    expect(screens.length).toBeGreaterThan(20);
    expect(screens.filter((route) => route.errorElement === undefined)).toEqual([]);
  });
});
