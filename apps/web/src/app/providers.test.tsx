import { ToastProvider } from '@crefle/web-ui';
import { createApiClient } from '@omf-mes/api-client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';

import { ApiClientProvider } from '../patterns/api-context';
import { SessionProvider, sessionKeys } from '../patterns/session';
import { SYNTHETIC_SESSION } from '../test/session-harness';
import { WarehouseLocationScreen } from '../screens/warehouse-location/screen';
import { appQueryDefaults } from './providers';

const refusingFetch = async (): Promise<Response> => {
  throw new TypeError('Failed to fetch');
};

const setVisibility = (value: 'visible' | 'hidden') => {
  Object.defineProperty(document, 'visibilityState', { value, configurable: true });
};

afterEach(() => {
  setVisibility('visible');
});

const renderWithAppDefaults = () => {
  const queryClient = new QueryClient({ defaultOptions: appQueryDefaults });
  const apiClient = createApiClient({ baseUrl: 'http://api.test', fetch: refusingFetch });
  queryClient.setQueryData(sessionKeys.current, SYNTHETIC_SESSION);

  render(
    <QueryClientProvider client={queryClient}>
      <ApiClientProvider client={apiClient}>
        <ToastProvider>
          <MemoryRouter initialEntries={['/master-data/warehouse-location']}>
            <SessionProvider>
              <WarehouseLocationScreen />
            </SessionProvider>
          </MemoryRouter>
        </ToastProvider>
      </ApiClientProvider>
    </QueryClientProvider>,
  );
};

describe('앱 캐시 기본값 — 조회 실패의 종결', () => {
  it('보이는 문서에서 조회 실패가 오류 배너로 종결된다', async () => {
    setVisibility('visible');
    renderWithAppDefaults();

    expect(
      await screen.findByText('목록을 불러오지 못했습니다', undefined, { timeout: 4000 }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('status', { name: '창고 목록을 불러오는 중' }),
    ).not.toBeInTheDocument();
  }, 10000);

  it('숨겨진 문서에서도 조회 실패가 오류 배너로 종결된다 — 보류에 갇히지 않는다', async () => {
    setVisibility('hidden');
    renderWithAppDefaults();

    expect(
      await screen.findByText('목록을 불러오지 못했습니다', undefined, { timeout: 4000 }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('status', { name: '창고 목록을 불러오는 중' }),
    ).not.toBeInTheDocument();
  }, 10000);

  it('조회 재시도를 자동으로 하지 않는다 — 재시도는 「다시 시도」로 사용자가 고른다', () => {
    expect(appQueryDefaults.queries?.retry).toBe(0);
  });

  it('주기 재조회를 전역으로 걸지 않는다 — 대시보드만 예외다(omf-all-around#115)', () => {
    expect(appQueryDefaults.queries?.refetchInterval).toBeUndefined();
    expect(appQueryDefaults.queries?.refetchOnWindowFocus).toBe(false);
  });

  it('첫 요청은 오프라인 보고와 무관하게 나간다', () => {
    expect(appQueryDefaults.queries?.networkMode).toBe('always');
    expect(appQueryDefaults.mutations?.networkMode).toBe('always');
  });
});
