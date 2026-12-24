import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { LOT_LIST_SIZE, useLotList } from './queries';

const TOTAL = 20;

const Probe = () => {
  const list = useLotList({ plantId: 1, supplierId: 2, itemId: 3 }, 'UNPRINTED');

  return (
    <>
      <output>
        {`${String(list.data?.items.length ?? 0)}/${String(list.data?.total ?? 0)} ${String(list.hasNextPage)}`}
      </output>
      <button type="button" onClick={() => void list.fetchNextPage()}>
        next
      </button>
    </>
  );
};

it('LOT 목록은 한 묶음씩 이어 받고, 겹친 LOT 은 한 번만 보인다', async () => {
  const pages: string[] = [];

  renderWithProviders(<Probe />, {
    fetch: createStubFetch([
      {
        match: (request) => new URL(request.url).pathname === '/logistics/material-lots',
        respond: (request) => {
          const search = new URL(request.url).searchParams;
          const page = Number(search.get('page'));
          const from = page === 1 ? 0 : LOT_LIST_SIZE - 1;

          pages.push(`${String(page)}:${search.get('size') ?? ''}`);

          return jsonResponse({
            items: Array.from({ length: page === 1 ? LOT_LIST_SIZE : 6 }, (_, index) => ({
              lotId: from + index,
            })),
            page: { page, size: LOT_LIST_SIZE, total: TOTAL },
            generation: null,
          });
        },
      },
    ]),
  });

  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('15/20 true'));
  await userEvent.click(screen.getByRole('button', { name: 'next' }));
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('20/20 false'));
  expect(pages).toEqual(['1:15', '2:15']);
});
