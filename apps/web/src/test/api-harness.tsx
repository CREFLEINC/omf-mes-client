import { ToastProvider } from '@crefle/web-ui';
import { createApiClient, type ApiClient } from '@omf-mes/api-client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  render,
  renderHook,
  type RenderHookResult,
  type RenderResult,
} from '@testing-library/react';
import { createContext, useContext, useState, type ReactNode } from 'react';
import { MemoryRouter, RouterProvider, createMemoryRouter, parsePath } from 'react-router';

import { ApiClientProvider } from '../patterns/api-context';
import { SessionProvider, sessionKeys, type Session } from '../patterns/session';
import { answerBatches } from './batch-reads';

const TEST_BASE_URL = 'http://api.test';

export type StubFetch = (request: Request) => Promise<Response>;

export interface StubRoute {
  match: (request: Request) => boolean;
  respond: (request: Request) => Response | Promise<Response>;
}

export const jsonResponse = (body: unknown, init: ResponseInit = {}): Response =>
  new Response(JSON.stringify(body), {
    status: 200,
    ...init,
    headers: { 'Content-Type': 'application/json', ...init.headers },
  });

export const createStubFetch =
  (routes: StubRoute[]): StubFetch =>
  async (request: Request): Promise<Response> => {
    const route = routes.find((candidate) => candidate.match(request));

    if (route === undefined) {
      throw new Error(`스텁에 없는 요청입니다: ${request.method} ${request.url}`);
    }

    return route.respond(request);
  };

/** 품목 묶음 조회에 답한다. 물은 품목마다 `itemOf` 를 부르고, 없는 품목은 응답에서 뺀다. */
export const itemTextsResponse = (
  request: Request,
  itemOf: (itemId: number) => object | undefined,
): Response => {
  const itemIds = new URL(request.url).searchParams.get('itemIds')?.split(',').map(Number) ?? [];

  return jsonResponse({
    items: itemIds.flatMap((itemId) => {
      const item = itemOf(itemId) as { erpSpec?: string | null } | undefined;
      return item === undefined ? [] : [{ itemId, itemSpec: item.erpSpec ?? null, ...item }];
    }),
  });
};

export const itemTextsRoute = (itemOf: (itemId: number) => object | undefined): StubRoute => ({
  match: (request) =>
    request.method === 'GET' && new URL(request.url).pathname === '/mdm/item-texts',
  respond: (request) => itemTextsResponse(request, itemOf),
});

const unstubbedFetch: StubFetch = async (request: Request): Promise<Response> => {
  throw new Error(`스텁에 없는 요청입니다: ${request.method} ${request.url}`);
};

export interface ProviderOptions {
  fetch?: StubFetch;
  route?: string;
  routeState?: unknown;
  session?: Session | null;
  withSessionProvider?: boolean;
  dataRouter?: boolean;
}

const RoutedChildren = createContext<ReactNode>(null);
const RoutedChildrenSlot = (): ReactNode => useContext(RoutedChildren);

type MemoryDataRouter = ReturnType<typeof createMemoryRouter>;

const DataRouterProvider = ({
  route,
  routerRef,
  children,
}: {
  route: string;
  routerRef: { current: MemoryDataRouter | null };
  children: ReactNode;
}) => {
  const [router] = useState(() =>
    createMemoryRouter([{ path: '*', element: <RoutedChildrenSlot /> }], {
      initialEntries: [route],
    }),
  );
  routerRef.current = router;

  return (
    <RoutedChildren.Provider value={children}>
      <RouterProvider router={router} />
    </RoutedChildren.Provider>
  );
};

interface TestEnvironment {
  queryClient: QueryClient;
  apiClient: ApiClient;
  routerRef: { current: MemoryDataRouter | null };
  Providers: ({ children }: { children: ReactNode }) => ReactNode;
}

const createEnvironment = (options: ProviderOptions): TestEnvironment => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, networkMode: 'always' },
      mutations: { retry: false, networkMode: 'always' },
    },
  });
  const apiClient = createApiClient({
    baseUrl: TEST_BASE_URL,
    fetch: answerBatches(options.fetch ?? unstubbedFetch),
  });

  if (options.session !== undefined) {
    queryClient.setQueryData(sessionKeys.current, options.session);
  }
  const route = options.route ?? '/';
  const routerRef: { current: MemoryDataRouter | null } = { current: null };

  const Providers = ({ children: inner }: { children: ReactNode }): ReactNode => {
    const children =
      options.withSessionProvider === true ? <SessionProvider>{inner}</SessionProvider> : inner;
    return (
      <QueryClientProvider client={queryClient}>
        <ApiClientProvider client={apiClient}>
          <ToastProvider>
            {options.dataRouter === true ? (
              <DataRouterProvider route={route} routerRef={routerRef}>
                {children}
              </DataRouterProvider>
            ) : (
              <MemoryRouter
                initialEntries={[
                  options.routeState === undefined
                    ? route
                    : { ...parsePath(route), state: options.routeState },
                ]}
              >
                {children}
              </MemoryRouter>
            )}
          </ToastProvider>
        </ApiClientProvider>
      </QueryClientProvider>
    );
  };

  return { queryClient, apiClient, routerRef, Providers };
};

export type ProvidedRenderResult = RenderResult & {
  queryClient: QueryClient;
  apiClient: ApiClient;
  router: MemoryDataRouter | null;
};

export const renderWithProviders = (
  ui: ReactNode,
  options: ProviderOptions = {},
): ProvidedRenderResult => {
  const { queryClient, apiClient, routerRef, Providers } = createEnvironment(options);

  const result = render(<Providers>{ui}</Providers>);

  return { ...result, queryClient, apiClient, router: routerRef.current };
};

export type ProvidedRenderHookResult<TResult> = RenderHookResult<TResult, unknown> & {
  queryClient: QueryClient;
  apiClient: ApiClient;
};

export const renderHookWithProviders = <TResult,>(
  hook: () => TResult,
  options: ProviderOptions = {},
): ProvidedRenderHookResult<TResult> => {
  const { queryClient, apiClient, Providers } = createEnvironment(options);

  const result = renderHook(hook, { wrapper: Providers });

  return { ...result, queryClient, apiClient };
};
