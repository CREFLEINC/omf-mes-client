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
  issueRequestNo: `SYN-REQ-${String(pickingOrderId)}`,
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

const cellsOf = async (text: string) =>
  [...((await screen.findByText(text)).closest('tr')?.cells ?? [])].map((cell) => cell.textContent);

describe('PcIssueRequests', () => {
  it('생산라인과 검색어를 따로 서버 조건으로 보내고, 조건을 바꾸면 첫 쪽부터 받는다', async () => {
    const { calls, user } = setup(250);

    await screen.findByText('SYN-REQ-1');
    expect(calls).toEqual([OPEN_PAGE]);
    expect(screen.getByRole('textbox', { name: stock.search.label })).toHaveFocus();

    await user.click(screen.getByRole('button', { name: nav.next }));
    await screen.findByText('SYN-REQ-101');
    expect(calls.at(-1)).toEqual({ ...OPEN_PAGE, page: '2' });

    await user.selectOptions(screen.getByRole('combobox', { name: t.state }), 'NO_STOCK');
    await waitFor(() => {
      expect(calls.at(-1)).toEqual({ ...OPEN_PAGE, progress: 'NO_STOCK' });
    });

    await user.type(screen.getByRole('textbox', { name: t.line }), ' SYN-L1 ');
    await waitFor(() => {
      expect(calls.at(-1)).toEqual({ ...OPEN_PAGE, progress: 'NO_STOCK', lineQ: 'SYN-L1' });
    });
    await user.type(screen.getByRole('textbox', { name: stock.search.label }), 'SYN-WO');
    await waitFor(() => {
      expect(calls.at(-1)).toEqual({
        ...OPEN_PAGE,
        progress: 'NO_STOCK',
        lineQ: 'SYN-L1',
        q: 'SYN-WO',
      });
    });
  });

  it('목록에는 품목 정보 없이 기한은 날짜만, 상태는 이름만 보인다', async () => {
    setup(1, [
      {
        ...order(1, 'SYN-LEAD'),
        itemCount: 3,
        pickedItemCount: 1,
        pickedLotCount: 1,
        urgent: true,
        requiredAt: '2026-12-27T01:00:00Z',
      },
    ]);

    expect((await cellsOf('SYN-REQ-1')).slice(1, 3)).toEqual(['12-27', t.states.PICKING]);
    expect(screen.queryByText('SYN-LEAD')).toBeNull();
  });

  it('고른 요청의 품목과 피킹할 위치를 아래에 보이고 그 안에서 품목을 찾는다', async () => {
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
    const { calls, details, user } = setup(2, undefined, {
      pickingOrder: {},
      lines: [],
      items: [item, { ...item, itemId: 8, itemCode: 'SYN-NONE', noLotLeft: true, locations: [] }],
    });
    const find = (): HTMLElement => screen.getByRole('textbox', { name: t.items.search });

    await screen.findByText('SYN-REQ-1');
    expect(find()).toBeDisabled();
    await user.click(screen.getByText('SYN-REQ-1'));
    expect((await cellsOf('SYN-PART')).at(-1)).toBe('SYN-A (125), SYN-B (75)');
    expect(await cellsOf('SYN-NONE')).toContain(t.items.noStock);
    expect(details).toEqual(['/logistics/picking-orders/1']);

    await user.type(find(), 'none');
    expect(screen.queryByText('SYN-PART')).toBeNull();
    expect(screen.getByText('SYN-NONE')).toBeInTheDocument();
    expect(screen.getByText(t.items.found(1, 2))).toBeInTheDocument();
    await user.type(find(), 'x');
    expect(screen.getByText(t.items.noMatch)).toBeInTheDocument();
    expect(calls).toHaveLength(1);

    await user.click(screen.getByText('SYN-REQ-2'));
    await screen.findByText('SYN-PART');
    expect(find()).toHaveValue('');
  });
});
