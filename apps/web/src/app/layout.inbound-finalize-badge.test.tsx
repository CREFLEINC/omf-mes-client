import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { SessionProvider } from '../patterns/session';
import { createStubFetch, jsonResponse, renderWithProviders } from '../test/api-harness';
import { SYNTHETIC_SESSION } from '../test/session-harness';
import { AppLayout } from './layout';

const t = messages.shellNav;
const HUB = '입고 관리';
const TAB = '입고 마감';

const setup = (options: { total?: number; permissions?: string[] } = {}) => {
  const counted: URL[] = [];
  renderWithProviders(
    <SessionProvider>
      <AppLayout>본문</AppLayout>
    </SessionProvider>,
    {
      session: {
        ...SYNTHETIC_SESSION,
        permissions: options.permissions ?? ['W-01-09', 'W-01-16'],
        scopes: [{ businessUnitId: 1, plantId: 11 }],
      },
      route: '/logistics/inbound-schedule',
      fetch: createStubFetch([
        {
          match: (request) => new URL(request.url).pathname === '/mdm/code-values',
          respond: () => jsonResponse({ items: [], page: { page: 1, size: 100, total: 0 } }),
        },
        {
          match: (request) => new URL(request.url).pathname === '/mdm/plants',
          respond: () =>
            jsonResponse({
              items: [
                {
                  plantId: 11,
                  plantCode: 'PL11',
                  plantName: 'Plant',
                  businessUnitId: 1,
                  isActive: true,
                },
              ],
              page: { page: 1, size: 100, total: 1 },
            }),
        },
        {
          match: (request) =>
            new URL(request.url).pathname === '/logistics/inbound-lots' &&
            new URL(request.url).searchParams.get('size') === '1',
          respond: (request) => {
            counted.push(new URL(request.url));
            return jsonResponse({
              items: [],
              page: { page: 1, size: 1, total: options.total ?? 5 },
            });
          },
        },
      ]),
    },
  );
  return { counted };
};

const finalizeTab = async (): Promise<HTMLElement> => {
  const tabs = await screen.findByRole('navigation', { name: HUB });
  return within(tabs).getByRole('link', { name: new RegExp(`^${TAB}`, 'u') });
};

describe('입고 마감 탭 최종 마감 대기 배지', () => {
  it('화면의 「최종 마감 대기」와 같은 조건으로 세어 탭 이름 옆에 보인다', async () => {
    const { counted } = setup();

    expect(
      await within(await finalizeTab()).findByLabelText(t.inboundFinalizePending(5)),
    ).toHaveTextContent('5');
    const query = counted[0] as URL;
    expect(query.searchParams.get('plantId')).toBe('11');
    expect(query.searchParams.get('erpSendModeCode')).toBe('ON_FINALIZE');
    expect(query.searchParams.get('finalizable')).toBe('true');
    expect(query.searchParams.has('receivingDateFrom')).toBe(false);
  });

  it('0건이면 배지가 없다', async () => {
    const { counted } = setup({ total: 0 });

    await waitFor(() => expect(counted.length).toBeGreaterThan(0));
    const tab = await finalizeTab();
    await waitFor(() =>
      expect(within(tab).queryByLabelText(t.inboundFinalizePending(0))).toBeNull(),
    );
  });

  it('입고 마감 화면 권한이 없으면 묻지 않는다', async () => {
    const { counted } = setup({ permissions: ['W-01-09'] });

    await screen.findByRole('navigation', { name: HUB });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(counted).toHaveLength(0);
  });
});
