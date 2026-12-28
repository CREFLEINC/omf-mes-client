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

const setup = (
  total: number,
  first: object[] = [order(1, 'SYN-SECOND'), order(2, 'SYN-FIRST')],
) => {
  const calls: Record<string, string>[] = [];

  renderWithProviders(<PcIssueRequests warehouseId={31} />, {
    route: '/pop/issue-requests',
    fetch: (request) => {
      const url = new URL(request.url);

      if (url.pathname === '/logistics/picking-orders') {
        const query = Object.fromEntries(url.searchParams);
        const items = query.page === '1' ? first : [order(101, 'SYN-NEXT')];

        calls.push(query);

        return Promise.resolve(
          jsonResponse({ items, page: { page: Number(query.page), size: 100, total } }),
        );
      }

      return Promise.resolve(jsonResponse({ items: [], page: { page: 1, size: 200, total: 0 } }));
    },
  });

  return { calls, user: userEvent.setup() };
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
  it('생산라인, 품목, 검색어를 따로 서버 조건으로 보내고, 조건을 바꾸면 첫 쪽부터 받는다', async () => {
    const { calls, user } = setup(250);

    await screen.findByText('SYN-FIRST');
    expect(calls).toEqual([OPEN_PAGE]);
    expect(screen.getByRole('textbox', { name: stock.search.label })).toHaveFocus();

    await user.click(screen.getByRole('button', { name: nav.next }));
    await screen.findByText('SYN-NEXT');
    expect(calls.at(-1)).toEqual({ ...OPEN_PAGE, page: '2' });

    await user.selectOptions(screen.getByRole('combobox', { name: t.state }), 'NO_STOCK');
    await waitFor(() => {
      expect(calls.at(-1)).toEqual({ ...OPEN_PAGE, progress: 'NO_STOCK' });
    });

    await user.type(screen.getByRole('textbox', { name: t.line }), ' SYN-L1 ');
    await waitFor(() => {
      expect(calls.at(-1)).toEqual({ ...OPEN_PAGE, progress: 'NO_STOCK', lineQ: 'SYN-L1' });
    });
    await user.type(screen.getByRole('textbox', { name: t.item }), 'SYN-F');
    await user.type(screen.getByRole('textbox', { name: stock.search.label }), 'SYN-WO');
    await waitFor(() => {
      expect(calls.at(-1)).toEqual({
        ...OPEN_PAGE,
        progress: 'NO_STOCK',
        lineQ: 'SYN-L1',
        itemQ: 'SYN-F',
        q: 'SYN-WO',
      });
    });

    await user.click(screen.getByRole('button', { name: stock.search.reset }));
    for (const box of screen.getAllByRole('textbox')) expect(box).toHaveValue('');
  });

  it('품목마다 한 줄에 피킹할 위치를 나열하고, 기한은 날짜만 상태는 이름만 보인다', async () => {
    const item = {
      itemId: 7,
      itemCode: 'SYN-PART',
      itemName: '합성 자재',
      itemSpec: null,
      uomCode: 'KG',
      requestedQty: 300,
      pickedQty: 100,
      remainingQty: 200,
      noLotLeft: false,
      locations: [
        { locationId: 1, locationCode: 'SYN-A', qty: 125 },
        { locationId: 2, locationCode: 'SYN-B', qty: 75 },
      ],
    };
    setup(1, [
      {
        ...order(1, 'SYN-PART'),
        itemCount: 2,
        pickedItemCount: 1,
        pickedLotCount: 1,
        urgent: true,
        requiredAt: '2026-12-27T01:00:00Z',
        items: [item, { ...item, itemId: 8, itemCode: 'SYN-NONE', noLotLeft: true, locations: [] }],
      },
    ]);
    const cellsOf = async (code: string) =>
      [...((await screen.findByText(code)).closest('tr')?.cells ?? [])].map(
        (cell) => cell.textContent,
      );

    const part = await cellsOf('SYN-PART');
    expect(part.slice(1, 3)).toEqual(['12-27', t.items.states.PICKING]);
    expect(part).toContain('SYN-A (125), SYN-B (75)');
    expect((await cellsOf('SYN-NONE')).slice(1, 3)).toEqual(['12-27', t.items.states.NO_STOCK]);
    expect(screen.getByText(t.counts(messages.popChrome.home.issueCount(1), 2))).toBeVisible();
  });
});
