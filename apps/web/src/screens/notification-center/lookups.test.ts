// @vitest-environment jsdom

import { waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderHookWithProviders,
  type StubFetch,
  type StubRoute,
} from '../../test/api-harness';
import { notificationEventListBody } from './fixtures';
import { useNotificationEventOptions } from './lookups';

const EVENTS_PATH = '/app/notification-events';

const eventsRoute = (respond: () => Response): StubRoute => ({
  match: (request) => new URL(request.url).pathname === EVENTS_PATH,
  respond,
});

const recordingFetch = (routes: StubRoute[]): { fetch: StubFetch; urls: URL[] } => {
  const urls: URL[] = [];
  const stub = createStubFetch(routes);

  return {
    urls,
    fetch: async (request) => {
      urls.push(new URL(request.url));

      return stub(request);
    },
  };
};

describe('useNotificationEventOptions', () => {
  it('계약 경로를 좁힘 인자 없이 부른다', async () => {
    const { fetch, urls } = recordingFetch([
      eventsRoute(() => jsonResponse(notificationEventListBody())),
    ]);
    const { result } = renderHookWithProviders(() => useNotificationEventOptions(), { fetch });

    await waitFor(() => {
      expect(result.current.entries.length).toBeGreaterThan(0);
    });

    expect(urls).toHaveLength(1);
    expect(urls[0]?.pathname).toBe(EVENTS_PATH);
    expect(urls[0]?.search).toBe('');
  });
});
