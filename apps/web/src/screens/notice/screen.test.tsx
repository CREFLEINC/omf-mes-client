import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { NoticeScreen } from './screen';

const t = messages.notice;
const pn = messages.screenPatterns.pageNav;

const setup = (route = '/notification/notices', total = 0) => {
  const listQueries: URL[] = [];
  const countQueries: URL[] = [];

  renderWithProviders(<NoticeScreen />, {
    fetch: createStubFetch([
      {
        match: (request) =>
          new URL(request.url).pathname === '/app/notices' &&
          new URL(request.url).searchParams.get('size') === '1',
        respond: (request) => {
          countQueries.push(new URL(request.url));
          return jsonResponse({ items: [], page: { page: 1, size: 1, total: 3 } });
        },
      },
      {
        match: (request) => new URL(request.url).pathname === '/app/notices',
        respond: (request) => {
          listQueries.push(new URL(request.url));
          const size = Number(new URL(request.url).searchParams.get('size') ?? '20');
          return jsonResponse({ items: [], page: { page: 1, size, total } });
        },
      },
      {
        match: (request) => new URL(request.url).pathname === '/production/work-orders',
        respond: () => jsonResponse({ items: [], page: { page: 1, size: 100, total: 0 } }),
      },
    ]),
    route,
  });

  return { countQueries, listQueries, user: userEvent.setup() };
};

const statusChip = (label: string) => new RegExp(`^${label} \\d+$`);

const filterPane = () =>
  within(screen.getByRole('region', { name: messages.common.paneList.filter }));

describe('NoticeScreen — 조회 조건(C-6)', () => {
  it('제목은 [조회]를 눌러야 조회되고, 같은 조건의 [조회]는 다시 조회한다', async () => {
    const { listQueries, user } = setup();

    await waitFor(() => {
      expect(listQueries.length).toBe(1);
    });
    await user.type(filterPane().getByPlaceholderText(t.filters.searchPlaceholder), '점검');
    expect(listQueries.length).toBe(1);

    await user.click(filterPane().getByRole('button', { name: messages.common.search }));
    await waitFor(() => {
      expect(listQueries.at(-1)?.searchParams.get('q')).toBe('점검');
    });
    const count = listQueries.length;

    await user.click(filterPane().getByRole('button', { name: messages.common.search }));
    await waitFor(() => {
      expect(listQueries.length).toBe(count + 1);
    });
  });
});

describe('NoticeScreen — 상태 선택', () => {
  it('처음에는 「게시 중」이 골라져 있고 종전과 같은 조건(activeOnly)으로 조회한다', async () => {
    const { listQueries } = setup();

    expect(await screen.findByRole('combobox', { name: t.filters.statusSelect })).toHaveTextContent(
      t.status.PUBLISHED,
    );
    expect(screen.queryByRole('button', { name: statusChip(t.status.PUBLISHED) })).toBeNull();
    await waitFor(() => {
      expect(listQueries.at(-1)?.searchParams.get('activeOnly')).toBe('true');
    });
    expect(listQueries.at(-1)?.searchParams.get('statusCode')).toBeNull();
  });

  it('다른 상태를 고르면 그 상태로, 「전체」를 고르면 상태 조건 없이 조회한다', async () => {
    const { listQueries, user } = setup();
    const pick = async (label: string): Promise<void> => {
      await user.click(screen.getByRole('combobox', { name: t.filters.statusSelect }));
      await user.click(await screen.findByRole('option', { name: label }));
    };

    await screen.findByRole('combobox', { name: t.filters.statusSelect });
    await pick(t.status.DRAFT);
    await waitFor(() => {
      expect(listQueries.at(-1)?.searchParams.get('statusCode')).toBe('DRAFT');
    });
    expect(listQueries.at(-1)?.searchParams.get('activeOnly')).toBeNull();

    await pick(t.filters.statusAll);
    await waitFor(() => {
      expect(listQueries.at(-1)?.searchParams.get('statusCode')).toBeNull();
    });
    expect(listQueries.at(-1)?.searchParams.get('activeOnly')).toBeNull();
  });
});

describe('NoticeScreen — 쪽 이동', () => {
  it('처음에는 100건씩 조회하고, 크기를 고르면 첫 쪽으로 돌아가 그 크기로 조회한다', async () => {
    const { listQueries, user } = setup('/notification/notices?page=2', 120);

    await screen.findByRole('navigation', { name: pn.label });
    expect(listQueries.at(-1)?.searchParams.get('size')).toBe('100');
    expect(screen.getByText(pn.total(120))).toBeVisible();

    await user.click(screen.getByRole('combobox', { name: pn.pageSize }));
    await user.click(screen.getByRole('option', { name: pn.pageSizeOption(20) }));

    await waitFor(() => {
      expect(listQueries.at(-1)?.searchParams.get('size')).toBe('20');
    });
    expect(listQueries.at(-1)?.searchParams.get('page')).toBe('1');
  });
});
