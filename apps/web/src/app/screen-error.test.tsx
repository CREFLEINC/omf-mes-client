import { createApiClient, startClientEvents } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Outlet, RouterProvider, createMemoryRouter, type RouteObject } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { appRouter } from '../routes';
import { PopCrash, PopScreenError } from './pop-screen-error';
import { AppCrash, ScreenError } from './screen-error';
import { screen as lazyScreen } from './screen-loader';

const t = messages.httpError;

interface Row {
  name: string;
}

const renderRoutes = (routes: RouteObject[], at: string) => {
  const router = createMemoryRouter(routes, { initialEntries: [at] });
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: 30_000 } },
  });

  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );

  return router;
};

const listScreen = (load: () => Promise<Row[]>) => () => {
  const { data } = useQuery({ queryKey: ['rows'], queryFn: load });

  return <p>{data === undefined ? '불러오는 중' : data.map((row) => row.name).join(',')}</p>;
};

const brokenThenFixed = () =>
  vi
    .fn<() => Promise<Row[]>>()
    .mockResolvedValueOnce([null as unknown as Row])
    .mockResolvedValueOnce([{ name: '교대 A' }]);

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('관리웹 오류 화면', () => {
  it('화면이 예외를 내도 메뉴는 남고, 다시 시도하면 서버에 다시 물어 화면이 돌아온다', async () => {
    const load = brokenThenFixed();
    const Screen = listScreen(load);
    const router = renderRoutes(
      [
        {
          path: '/',
          element: (
            <div>
              <nav>메뉴</nav>
              <Outlet />
            </div>
          ),
          errorElement: <AppCrash />,
          children: [{ path: 'screen', element: <Screen />, errorElement: <ScreenError /> }],
        },
      ],
      '/screen?tab=2',
    );

    expect(await screen.findByRole('alert')).toHaveTextContent(t.screenTitle);
    expect(screen.getByText('메뉴')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: messages.common.retry }));

    expect(await screen.findByText('교대 A')).toBeInTheDocument();
    expect(load).toHaveBeenCalledTimes(2);
    expect(router.state.location.search).toBe('?tab=2');
  });

  it('화면 코드를 못 받으면 메뉴는 남고 오류 화면이 뜨며, 다시 시도하면 다시 받아 화면이 나온다', async () => {
    const Late = () => <p>늦게 온 화면</p>;
    const load = vi
      .fn<() => Promise<{ Late: typeof Late }>>()
      .mockRejectedValueOnce(new Error('끊김'))
      .mockRejectedValueOnce(new Error('끊김'))
      .mockRejectedValueOnce(new Error('끊김'))
      .mockResolvedValue({ Late });
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))),
    );

    renderRoutes(
      [
        {
          path: '/',
          element: (
            <div>
              <nav>메뉴</nav>
              <Outlet />
            </div>
          ),
          errorElement: <AppCrash />,
          children: [
            {
              path: 'screen',
              lazy: lazyScreen(load, (loaded) => <loaded.Late />),
              errorElement: <ScreenError />,
            },
          ],
        },
      ],
      '/screen',
    );

    expect(await screen.findByRole('alert', undefined, { timeout: 4_000 })).toHaveTextContent(
      t.screenTitle,
    );
    expect(screen.getByText('메뉴')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: messages.common.retry }));

    expect(await screen.findByText('늦게 온 화면')).toBeInTheDocument();
    expect(load).toHaveBeenCalledTimes(4);
  });

  it('화면 틀이 예외를 내면 전체 오류 화면에서 다시 시작할 수 있다', async () => {
    const Layout = (): never => {
      throw new Error('boom');
    };

    renderRoutes([{ path: '/', element: <Layout />, errorElement: <AppCrash /> }], '/');

    expect(await screen.findByRole('alert')).toHaveTextContent(t.screenTitle);
    expect(screen.getByRole('button', { name: t.screenRestart })).toBeEnabled();
  });

  it('모든 화면 경로에 오류 화면이 붙어 있다', () => {
    const [root] = appRouter.routes;
    const screens = root?.children ?? [];

    expect(root?.hasErrorBoundary).toBe(true);
    expect(screens.length).toBeGreaterThan(50);
    expect(screens.filter((route) => !route.hasErrorBoundary)).toEqual([]);
    expect(appRouter.routes.find((route) => route.path === '/login')?.hasErrorBoundary).toBe(true);
  });
});

describe('POP 오류 화면', () => {
  it('다시 시도하면 캐시에 남은 응답을 버리고 서버에 다시 묻는다', async () => {
    const load = brokenThenFixed();
    const Screen = listScreen(load);

    renderRoutes(
      [
        {
          path: '/',
          element: <Outlet />,
          children: [{ path: 'screen', element: <Screen />, errorElement: <PopScreenError /> }],
        },
      ],
      '/screen',
    );

    await userEvent.click(
      await screen.findByRole('button', { name: messages.popChrome.screenError.retry }),
    );

    expect(await screen.findByText('교대 A')).toBeInTheDocument();
    expect(load).toHaveBeenCalledTimes(2);
  });
});

describe('오류 화면이 뜨면 서버에 알린다', () => {
  it.each([
    ['관리웹 화면', ScreenError],
    ['관리웹 전체', AppCrash],
    ['POP 화면', PopScreenError],
    ['POP 전체', PopCrash],
  ])('%s', async (_, ErrorScreen) => {
    const sent: Request[] = [];
    const { client } = createApiClient({
      baseUrl: 'http://mock.test',
      fetch: (request) => {
        sent.push(request);
        return Promise.resolve(new Response(null, { status: 202 }));
      },
    });
    const stop = startClientEvents({
      client,
      appCode: 'WEB',
      appVersion: () => Promise.resolve(null),
    });
    const Broken = (): never => {
      throw new Error('boom');
    };
    renderRoutes([{ path: '/', element: <Broken />, errorElement: <ErrorScreen /> }], '/');

    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.waitFor(() => {
      expect(sent).toHaveLength(1);
    });
    visibility.mockRestore();
    stop();

    expect(await sent[0]?.json()).toMatchObject({
      appVersion: 'dev',
      events: [{ kindCode: 'SCREEN_ERROR', message: 'boom' }],
    });
  });
});
