import { ThemeProvider, ToastProvider } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { QueryClient, QueryClientProvider, type DefaultOptions } from '@tanstack/react-query';
import type { ApiClient } from '@omf-mes/api-client';
import { useMemo, type ReactNode } from 'react';

import { ApiClientProvider } from '../patterns/api-context';
import { AppUpdaterProvider } from '../patterns/app-update/native';
import { useProbeWhileSilent } from '../patterns/online-status';
import { DeviceRegistrationProvider } from '../patterns/device-registration';
import { LocalNetworkProvider } from '../patterns/local-network';
import { OutboxProvider } from '../patterns/outbox';
import { useRefetchOnRegain } from '../patterns/refetch-on-regain';
import { TaskDraftProvider } from '../patterns/task-draft';
import { WorkerSessionProvider } from '../patterns/worker-session';
import { createOutboxTransport } from './outbox-transport';

export const appQueryDefaults: DefaultOptions = {
  queries: {
    retry: 0,
    refetchOnWindowFocus: false,
    staleTime: 30_000,
    networkMode: 'always',
  },
  mutations: { retry: 0, networkMode: 'always' },
};

const queryClient = new QueryClient({ defaultOptions: appQueryDefaults });

interface AppProvidersProps {
  apiClient: ApiClient;
  children: ReactNode;
}

const RegainWatch = () => {
  useRefetchOnRegain();

  return null;
};

const ServerProbe = ({ baseUrl }: { baseUrl: string }) => {
  useProbeWhileSilent(baseUrl);

  return null;
};

export const AppProviders = ({ apiClient, children }: AppProvidersProps) => {
  const sendOutboxEntry = useMemo(() => createOutboxTransport(apiClient), [apiClient]);

  return (
    <QueryClientProvider client={queryClient}>
      <RegainWatch />
      <ServerProbe baseUrl={apiClient.baseUrl} />
      <ApiClientProvider client={apiClient}>
        <AppUpdaterProvider>
          <DeviceRegistrationProvider>
            <LocalNetworkProvider>
              <OutboxProvider send={sendOutboxEntry}>
                <WorkerSessionProvider>
                  <TaskDraftProvider>
                    <ThemeProvider defaultTheme="system">
                      <ToastProvider
                        label={messages.common.shell.notifications}
                        position="top-center"
                      >
                        {children}
                      </ToastProvider>
                    </ThemeProvider>
                  </TaskDraftProvider>
                </WorkerSessionProvider>
              </OutboxProvider>
            </LocalNetworkProvider>
          </DeviceRegistrationProvider>
        </AppUpdaterProvider>
      </ApiClientProvider>
    </QueryClientProvider>
  );
};
