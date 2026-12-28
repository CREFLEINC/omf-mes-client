import { messages } from '@omf-mes/i18n';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { jsonResponse, renderWithProviders } from '../../test/api-harness';
import { PcIssueRequests } from './pc-screen';

const t = messages.popIssueRequests;
const stock = messages.popStockInquiry;
const nav = messages.screenPatterns.pageNav;

const order = (pickingOrderId: number, itemCode: string) => ({
  pickingOrderId,
  itemCount: 1,
  leadItem: { itemId: pickingOrderId, itemCode, itemName: '합성 품목' },
  pickedLotCount: 0,
  stockAvailable: true,
  statusCode: 'REGISTERED',
});

const setup = (total: number) => {
  const calls: Record<string, string>[] = [];
  const details: string[] = [];

  renderWithProviders(<PcIssueRequests warehouseId={31} />, {
    route: '/pop/issue-requests',
    fetch: (request) => {
      const url = new URL(request.url);

      if (url.pathname === '/logistics/picking-orders') {
        const query = Object.fromEntries(url.searchParams);
        const items =
          query.page === '1'
            ? [order(1, 'SYN-SECOND'), order(2, 'SYN-FIRST')]
            : [order(101, 'SYN-NEXT')];

        calls.push(query);

        return Promise.resolve(
          jsonResponse({ items, page: { page: Number(query.page), size: 100, total } }),
        );
      }
      if (url.pathname.startsWith('/logistics/picking-orders/')) {
        details.push(url.pathname);

        return Promise.resolve(jsonResponse({ pickingOrder: {}, lines: [], items: [] }));
      }

      return Promise.resolve(jsonResponse({ items: [], page: { page: 1, size: 200, total: 0 } }));
    },
  });

  return { calls, details, user: userEvent.setup() };
};

const OPEN_PAGE = {
  warehouseId: '31',
  sourceDocumentTypeCode: 'MATERIAL_ISSUE_REQUEST',
  progress: 'OPEN',
  sort: 'due',
  page: '1',
  size: '100',
};

describe('PcIssueRequests', () => {
  it('진행 상태와 검색어를 서버 조건으로 보내고, 조건을 바꾸면 첫 쪽부터 받는다', async () => {
    const { calls, user } = setup(250);

    await screen.findByText('SYN-FIRST');
    expect(calls).toEqual([OPEN_PAGE]);

    await user.click(screen.getByRole('button', { name: nav.next }));
    await screen.findByText('SYN-NEXT');
    expect(calls.at(-1)).toEqual({ ...OPEN_PAGE, page: '2' });

    await user.selectOptions(screen.getByRole('combobox', { name: t.state }), 'NO_STOCK');
    await waitFor(() => {
      expect(calls.at(-1)).toEqual({ ...OPEN_PAGE, progress: 'NO_STOCK' });
    });

    await user.type(screen.getByRole('textbox', { name: stock.search.label }), ' SYN-L1 ');
    await waitFor(() => {
      expect(calls.at(-1)).toEqual({ ...OPEN_PAGE, progress: 'NO_STOCK', q: 'SYN-L1' });
    });
    expect(calls).toHaveLength(4);
  });

  it('받은 순서를 그대로 쓰고, 쪽을 넘기면 고른 요청을 풀어 상세를 다시 조회하지 않는다', async () => {
    const { details, user } = setup(101);

    await user.click(await screen.findByText('SYN-SECOND'));
    await waitFor(() => {
      expect(details).toEqual(['/logistics/picking-orders/1']);
    });
    const codes = screen.getAllByText(/^SYN-(FIRST|SECOND)$/u).map((cell) => cell.textContent);
    expect(codes).toEqual(['SYN-SECOND', 'SYN-FIRST']);

    await user.click(screen.getByRole('button', { name: nav.next }));
    await screen.findByText('SYN-NEXT');
    expect(screen.getByText(t.awaiting)).toBeInTheDocument();
    expect(details).toHaveLength(1);
  });
});
