import { ThemeProvider, ToastProvider, type ThemeProviderProps } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { QueryClient, QueryClientProvider, type DefaultOptions } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { ApiClientProvider } from '../patterns/api-context';
import { SessionProvider } from '../patterns/session';
import { apiClient } from './api';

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
  defaultTheme?: ThemeProviderProps['defaultTheme'];
  children: ReactNode;
}

export const AppProviders = ({ defaultTheme = 'system', children }: AppProvidersProps) => {
  return (
    <QueryClientProvider client={queryClient}>
      <ApiClientProvider client={apiClient}>
        <SessionProvider>
          <ThemeProvider defaultTheme={defaultTheme}>
            <ToastProvider label={messages.common.shell.notifications} position="bottom-right">
              {children}
            </ToastProvider>
          </ThemeProvider>
        </SessionProvider>
      </ApiClientProvider>
    </QueryClientProvider>
  );
};
