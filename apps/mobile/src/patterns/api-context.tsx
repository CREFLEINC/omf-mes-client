import type { ApiClient } from '@omf-mes/api-client';
import { createContext, use, type ReactNode } from 'react';

const ApiClientContext = createContext<ApiClient | null>(null);

export interface ApiClientProviderProps {
  client: ApiClient;
  children: ReactNode;
}

export const ApiClientProvider = ({ client, children }: ApiClientProviderProps) => {
  return <ApiClientContext value={client}>{children}</ApiClientContext>;
};

export const useApiClient = (): ApiClient => {
  const client = use(ApiClientContext);

  if (client === null) {
    throw new Error('useApiClient는 ApiClientProvider 안에서만 쓸 수 있습니다.');
  }

  return client;
};
