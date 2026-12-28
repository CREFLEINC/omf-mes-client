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
  detail: object = { pickingOrder: {}, lines: [], items: [] },
) => {
  const calls: Record<string, string>[] = [];
  const details: string[] = [];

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
      if (url.pathname.startsWith('/logistics/picking-orders/')) {
        details.push(url.pathname);

        return Promise.resolve(jsonResponse(detail));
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

  it('목록에 첫 품목의 요청 수량과 재고 위치를 나열한다', async () => {
    const place = (locationId: number, locationCode: string, locationAlias: string | null) => ({
      locationId,
      locationCode,
      locationAlias,
    });
    const many = order(1, 'SYN-MANY');
    setup(3, [
      {
        ...many,
        itemCount: 3,
        requestedQty: 9000,
        uomCode: 'EA',
        leadItem: {
          ...many.leadItem,
          requestedQty: 5000,
          uomCode: 'EA',
          stockLocations: [place(1, 'SYN-L1', '합성 선반 1'), place(2, 'SYN-SYS-STAGING', null)],
        },
      },
      { ...order(2, 'SYN-ONE'), requestedQty: 12.5, uomCode: 'KG' },
      { ...order(3, 'SYN-MIXED'), itemCount: 2, requestedQty: 700, uomCode: 'EA' },
    ]);
    const cellsOf = async (code: string) =>
      [...((await screen.findByText(code)).closest('tr')?.cells ?? [])].map(
        (cell) => cell.textContent,
      );

    const many1 = await cellsOf('SYN-MANY');
    expect(many1).toContain('5,000 EA');
    expect(many1).toContain('합성 선반 1, 적치 대기');
    expect(await cellsOf('SYN-ONE')).toContain('12.5 KG');
    expect((await cellsOf('SYN-MIXED')).join('|')).not.toContain('700');
  });

  it('고른 요청의 품목마다 한 줄에 피킹할 위치와 수량을 나열한다', async () => {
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
    const { user } = setup(1, [order(1, 'SYN-ONLY')], {
      pickingOrder: {},
      lines: [],
      items: [
        item,
        {
          ...item,
          itemId: 8,
          itemCode: 'SYN-NONE',
          pickedQty: 0,
          remainingQty: 300,
          noLotLeft: true,
          locations: [],
        },
      ],
    });

    await user.click(await screen.findByText('SYN-ONLY'));
    const rowOf = async (code: string) =>
      [...((await screen.findByText(code)).closest('tr')?.cells ?? [])].map(
        (cell) => cell.textContent,
      );

    expect((await rowOf('SYN-PART')).at(-1)).toBe('SYN-A (125), SYN-B (75)');
    const none = await rowOf('SYN-NONE');
    expect(none).toContain(t.items.noStock);
    expect(none.at(-1)).toBe(stock.none);
  });
});
