import { createApiClient } from '@omf-mes/api-client';
import { render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { setLocale } from '@omf-mes/i18n';

import { ApiClientProvider } from '../patterns/api-context';
import { OutboxProvider } from '../patterns/outbox';
import { WorkerSessionProvider } from '../patterns/worker-session';

const HANGUL = /[가-힣]/;

describe('베트남어 셸', () => {
  beforeEach(() => {
    setLocale('vi');
  });

  afterEach(() => {
    setLocale('ko');
  });

  it('뼈대의 이름에 한국어가 남지 않는다', async () => {
    const { AppLayout } = await import('./layout');

    const { container } = render(
      <QueryClientProvider client={new QueryClient()}>
        <ApiClientProvider
          client={createApiClient({
            baseUrl: 'http://api.test',
            fetch: () => Promise.reject(new Error('이 시험은 서버를 부르지 않는다')),
          })}
        >
          <MemoryRouter>
            <OutboxProvider send={async () => ({ ok: true })}>
              <WorkerSessionProvider>
                <AppLayout>
                  <p>noi dung</p>
                </AppLayout>
              </WorkerSessionProvider>
            </OutboxProvider>
          </MemoryRouter>
        </ApiClientProvider>
      </QueryClientProvider>,
    );

    const offenders: string[] = [];

    for (const element of container.querySelectorAll('*')) {
      for (const name of ['aria-label', 'title', 'alt', 'placeholder']) {
        const value = element.getAttribute(name);

        if (value !== null && HANGUL.test(value)) {
          offenders.push(`${element.tagName}[${name}] — ${value}`);
        }
      }

      for (const node of element.childNodes) {
        const text = node.nodeType === node.TEXT_NODE ? (node.textContent ?? '').trim() : '';

        if (text !== '' && HANGUL.test(text)) {
          offenders.push(`${element.tagName} — ${text}`);
        }
      }
    }

    expect(offenders).toEqual([]);
  });
});
