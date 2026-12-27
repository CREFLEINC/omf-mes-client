import { fireEvent, screen, waitFor } from '@testing-library/react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { describe, expect, it } from 'vitest';

import { jsonResponse, renderWithProviders, type StubFetch } from '../test/api-harness';
import { useApiClient } from './api-context';
import { ApiRequestError } from './request';
import { fetchUomList } from './uom-list';

const UOM_LIST = {
  items: [{ uomId: 1, uomCode: 'EA', uomName: '개', decimalScale: 0, isActive: true }],
  page: { page: 1, size: 200, total: 1 },
};

const uomServer = (): {
  fetch: StubFetch;
  seen: Request[];
  failNext: () => void;
  failAlways: () => void;
} => {
  const seen: Request[] = [];
  let failuresLeft = 0;

  return {
    seen,
    failNext: () => {
      failuresLeft = 1;
    },
    failAlways: () => {
      failuresLeft = Number.POSITIVE_INFINITY;
    },
    fetch: (request) => {
      seen.push(request);
      const isFailing = failuresLeft > 0;
      failuresLeft -= 1;

      return Promise.resolve(
        isFailing ? jsonResponse({ code: 'UNAVAILABLE' }, { status: 503 }) : jsonResponse(UOM_LIST),
      );
    },
  };
};

const SCREEN_RETRIES = 2;

const UomCode = ({ screenName }: { screenName: string }): ReactNode => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const codes = useQuery({
    queryKey: [screenName, 'uoms'] as const,
    queryFn: async () => (await fetchUomList(queryClient, client)).items.map((uom) => uom.uomCode),
  });

  return <output aria-label={screenName}>{codes.data?.join(',') ?? 'none'}</output>;
};

const TwoScreens = ({ isSecondOpenAtStart }: { isSecondOpenAtStart: boolean }): ReactNode => {
  const [isSecondOpen, setSecondOpen] = useState(isSecondOpenAtStart);

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setSecondOpen(true);
        }}
      >
        open
      </button>
      <UomCode screenName="first" />
      {isSecondOpen ? <UomCode screenName="second" /> : null}
    </>
  );
};

const queryOf = (request: Request | undefined): string =>
  request === undefined ? '' : new URL(request.url).search;

describe('fetchUomList — 화면마다 따로 묻던 단위 목록을 한 번만 받는다', () => {
  it('캐시 키가 다른 두 조회가 함께 떠도 서버에는 한 번만 묻고, 비활성 단위까지 한 쪽에 받는다', async () => {
    const server = uomServer();
    renderWithProviders(<TwoScreens isSecondOpenAtStart />, { fetch: server.fetch });

    await waitFor(() => {
      expect(screen.getByLabelText('second')).toHaveTextContent('EA');
    });
    expect(screen.getByLabelText('first')).toHaveTextContent('EA');
    expect(server.seen).toHaveLength(1);
    expect(queryOf(server.seen[0])).toBe('?includeInactive=true&size=200');
  });

  it('앞 조회가 받아 둔 목록을 뒤에 연 조회가 그대로 쓴다', async () => {
    const server = uomServer();
    renderWithProviders(<TwoScreens isSecondOpenAtStart={false} />, { fetch: server.fetch });

    await waitFor(() => {
      expect(screen.getByLabelText('first')).toHaveTextContent('EA');
    });
    fireEvent.click(screen.getByRole('button', { name: 'open' }));

    await waitFor(() => {
      expect(screen.getByLabelText('second')).toHaveTextContent('EA');
    });
    expect(server.seen).toHaveLength(1);
  });

  it('실패한 응답은 남겨 두지 않아, 뒤에 연 조회가 다시 물어 받는다', async () => {
    const server = uomServer();
    server.failNext();
    renderWithProviders(<TwoScreens isSecondOpenAtStart={false} />, { fetch: server.fetch });

    await waitFor(() => {
      expect(server.seen).toHaveLength(1);
    });
    fireEvent.click(screen.getByRole('button', { name: 'open' }));

    await waitFor(() => {
      expect(screen.getByLabelText('second')).toHaveTextContent('EA');
    });
    expect(server.seen).toHaveLength(2);
  });

  it('일시 오류는 화면 조회가 다시 묻는 횟수만큼만 서버에 간다', async () => {
    const server = uomServer();
    server.failAlways();
    const { queryClient, apiClient } = renderWithProviders(null, { fetch: server.fetch });
    queryClient.setDefaultOptions({
      queries: { retry: SCREEN_RETRIES, retryDelay: 0, networkMode: 'always' },
    });

    await expect(
      queryClient.fetchQuery({
        queryKey: ['screen', 'uoms'],
        queryFn: () => fetchUomList(queryClient, apiClient.client),
      }),
    ).rejects.toBeInstanceOf(ApiRequestError);
    expect(server.seen).toHaveLength(1 + SCREEN_RETRIES);
  });
});
