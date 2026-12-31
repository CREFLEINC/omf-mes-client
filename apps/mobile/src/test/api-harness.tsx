import { ToastProvider } from '@crefle/web-ui';
import { createApiClient, type ApiClient } from '@omf-mes/api-client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  render,
  renderHook,
  type RenderHookResult,
  type RenderResult,
} from '@testing-library/react';
import type { ReactNode } from 'react';

import { appQueryDefaults } from '../app/providers';
import { ApiClientProvider } from '../patterns/api-context';
import { AppUpdaterProvider, type AppUpdater } from '../patterns/app-update/native';
import { isPickingHandledElsewhere } from '../screens/material-picking/issue-errors';
import { OutboxProvider } from '../patterns/outbox';
import { createOutboxTransport } from '../app/outbox-transport';
import { TaskDraftProvider } from '../patterns/task-draft';
import { WorkerSessionProvider } from '../patterns/worker-session';
import { DeviceRegistrationProvider } from '../patterns/device-registration';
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

export interface ProviderOptions {
  fetch: StubFetch;
  queryClient?: QueryClient;
  updater?: AppUpdater;
}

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

export const createTestQueryClient = (): QueryClient =>
  new QueryClient({
    defaultOptions: {
      ...appQueryDefaults,
      queries: { ...appQueryDefaults.queries, retry: false },
    },
  });

export type ProvidedRenderHookResult<TResult> = RenderHookResult<TResult, unknown> & {
  apiClient: ApiClient;
};

const createProviders = (fetch: StubFetch, shared?: QueryClient, updater?: AppUpdater) => {
  const queryClient = shared ?? createTestQueryClient();
  const apiClient = createApiClient({ baseUrl: TEST_BASE_URL, fetch: answerBatches(fetch) });

  const Providers = ({ children }: { children: ReactNode }): ReactNode => (
    <QueryClientProvider client={queryClient}>
      <ApiClientProvider client={apiClient}>
        <AppUpdaterProvider updater={updater}>
          <DeviceRegistrationProvider>
            <OutboxProvider
              send={createOutboxTransport(apiClient)}
              isHandledElsewhere={isPickingHandledElsewhere}
            >
              <WorkerSessionProvider>
                <TaskDraftProvider>
                  <ToastProvider>{children}</ToastProvider>
                </TaskDraftProvider>
              </WorkerSessionProvider>
            </OutboxProvider>
          </DeviceRegistrationProvider>
        </AppUpdaterProvider>
      </ApiClientProvider>
    </QueryClientProvider>
  );

  return { apiClient, Providers };
};

export const renderHookWithProviders = <TResult,>(
  hook: () => TResult,
  options: ProviderOptions,
): ProvidedRenderHookResult<TResult> => {
  const { apiClient, Providers } = createProviders(
    options.fetch,
    options.queryClient,
    options.updater,
  );
  const result = renderHook(hook, { wrapper: Providers });

  return { ...result, apiClient };
};

export type ProvidedRenderResult = RenderResult & { apiClient: ApiClient };

export const renderWithProviders = (
  ui: ReactNode,
  options: ProviderOptions,
): ProvidedRenderResult => {
  const { apiClient, Providers } = createProviders(
    options.fetch,
    options.queryClient,
    options.updater,
  );
  const result = render(<Providers>{ui}</Providers>);

  return { ...result, apiClient };
};
