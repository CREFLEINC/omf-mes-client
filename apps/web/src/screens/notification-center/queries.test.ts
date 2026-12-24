// @vitest-environment jsdom

import { messages } from '@omf-mes/i18n';
import { act, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderHookWithProviders,
  type StubFetch,
  type StubRoute,
} from '../../test/api-harness';
import { notificationListBody } from './fixtures';
import { describeWriteError } from './write-error-banner';
import {
  useMarkAllRead,
  useMarkRead,
  useNotificationList,
  type NotificationListQuery,
} from './queries';

const LIST_PATH = '/app/notifications';

const KST_PERIOD: NotificationListQuery = {
  occurredFrom: '2026-08-11T00:00:00+09:00',
  occurredTo: '2026-08-17T23:59:59+09:00',
};

const listRoute: StubRoute = {
  match: (request) => new URL(request.url).pathname === LIST_PATH,
  respond: () => jsonResponse(notificationListBody()),
};

const recordingFetch = (): { fetch: StubFetch; urls: URL[] } => {
  const urls: URL[] = [];
  const stub = createStubFetch([listRoute]);

  return {
    urls,
    fetch: async (request) => {
      urls.push(new URL(request.url));

      return stub(request);
    },
  };
};

describe('useNotificationList', () => {
  it('기간을 실어 목록을 부른다', async () => {
    const { fetch, urls } = recordingFetch();
    const { result } = renderHookWithProviders(() => useNotificationList(KST_PERIOD), { fetch });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    expect(urls).toHaveLength(1);
    expect(urls[0]?.pathname).toBe(LIST_PATH);
    expect(urls[0]?.searchParams.get('occurredFrom')).toBe('2026-08-11T00:00:00+09:00');
    expect(urls[0]?.searchParams.get('occurredTo')).toBe('2026-08-17T23:59:59+09:00');
  });

  it('쪽 크기를 싣지 않는다 — 서버 기본값을 쓴다', () => {
    const { fetch, urls } = recordingFetch();
    renderHookWithProviders(() => useNotificationList(KST_PERIOD), { fetch });

    return waitFor(() => {
      expect(urls).toHaveLength(1);
      expect(urls[0]?.searchParams.has('size')).toBe(false);
    });
  });

  it('보낼 수 없는 기간에서는 한 번도 부르지 않는다', async () => {
    const { fetch, urls } = recordingFetch();
    const { result } = renderHookWithProviders(() => useNotificationList(null), { fetch });

    await waitFor(() => {
      expect(result.current.fetchStatus).toBe('idle');
    });

    expect(urls).toHaveLength(0);
  });
});

describe('useMarkRead — 되먹임 예외는 요청 실패가 아니다', () => {
  const READ_PATH = '/app/notifications/7101:read';

  const markReadRoute = (respond: () => Response): StubRoute => ({
    match: (request) => request.method === 'POST' && new URL(request.url).pathname === READ_PATH,
    respond,
  });

  it('되먹임 실패의 본문이 다시 조회하라는 길만 말한다', async () => {
    const { result } = renderHookWithProviders(
      () =>
        useMarkRead({
          onSuccess: () => {
            throw new Error('합성 되먹임 예외');
          },
        }),
      { fetch: createStubFetch([markReadRoute(() => new Response(null, { status: 204 }))]) },
    );

    act(() => {
      result.current.markRead(7101);
    });

    await waitFor(() => {
      expect(result.current.failure).not.toBeNull();
    });

    const failure = result.current.failure;
    const body = failure === null ? '' : describeWriteError(failure.error);

    expect(body).toBe(messages.notificationCenter.writeError.feedbackDescription);
    expect(body).not.toBe(messages.notificationCenter.writeError.notFound);
  });

  it('요청이 실패하면 요청 갈래로 기록한다', async () => {
    const { result } = renderHookWithProviders(
      () =>
        useMarkRead({
          onSuccess: () => undefined,
        }),
      {
        fetch: createStubFetch([
          markReadRoute(() => jsonResponse({ message: '' }, { status: 403 })),
        ]),
      },
    );

    act(() => {
      result.current.markRead(7101);
    });

    await waitFor(() => {
      expect(result.current.failure).not.toBeNull();
    });

    expect(result.current.failure?.kind).toBe('request');
    expect(result.current.failure?.cause).toBeUndefined();
  });
});

describe('useMarkAllRead — 되먹임 예외는 요청 실패가 아니다', () => {
  const READ_ALL_PATH = '/app/notifications:read-all';

  const readAllRoute = (respond: () => Response): StubRoute => ({
    match: (request) =>
      request.method === 'POST' && new URL(request.url).pathname === READ_ALL_PATH,
    respond,
  });

  it('요청이 실패하면 요청 갈래로 기록한다', async () => {
    const { result } = renderHookWithProviders(
      () => useMarkAllRead({ onSuccess: () => undefined }),
      {
        fetch: createStubFetch([
          readAllRoute(() => jsonResponse({ message: '' }, { status: 500 })),
        ]),
      },
    );

    act(() => {
      result.current.markAllRead();
    });

    await waitFor(() => {
      expect(result.current.failure).not.toBeNull();
    });

    expect(result.current.failure?.kind).toBe('request');
    expect(result.current.failure?.cause).toBeUndefined();
  });
});
