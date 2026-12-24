import { messages } from '@omf-mes/i18n';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { EMPTY_FILTERS, type QueueFilters } from './filters';
import { QueueFilterBar } from './queue-filter-bar';

const t = messages.iqcInspection.filters;

const ITEM_LABEL = 'SAMPLE-ITEM-01 · 합성 품목 가';
const SUPPLIER_LABEL = 'SAMPLE-SUP-01 · 합성 공급사 가';

const isGet = (request: Request, pathname: string): boolean =>
  request.method === 'GET' && new URL(request.url).pathname === pathname;

const ITEM = { itemId: 1001, itemCode: 'SAMPLE-ITEM-01', itemName: '합성 품목 가', isActive: true };
const PARTNERS = [
  { partnerId: 2002, partnerCode: 'SAMPLE-SUP-01', partnerName: '합성 공급사 가', isActive: true },
  { partnerId: 2003, partnerCode: 'SAMPLE-SUP-02', partnerName: '합성 공급사 나', isActive: true },
];

const routes = (): StubRoute[] => [
  {
    match: (request) => isGet(request, '/mdm/items/1001'),
    respond: () => jsonResponse({ item: ITEM, editability: {} }),
  },
  {
    match: (request) => isGet(request, '/mdm/items'),
    respond: () => jsonResponse({ items: [ITEM], page: { page: 1, size: 50, total: 1 } }),
  },
  {
    match: (request) => isGet(request, '/mdm/code-values'),
    respond: () =>
      jsonResponse({
        items: [
          { code: 'RAW', codeName: '원자재' },
          { code: 'FINISHED', codeName: '제품' },
          { code: 'SEMI', codeName: '반제품' },
        ],
        page: { page: 1, size: 100, total: 3 },
      }),
  },
  {
    match: (request) => isGet(request, '/mdm/partners/2002'),
    respond: () => jsonResponse(PARTNERS[0]),
  },
  {
    match: (request) => isGet(request, '/mdm/partners'),
    respond: () => jsonResponse({ items: PARTNERS, page: { page: 1, size: 50, total: 2 } }),
  },
];

const renderBar = (appliedFilters: QueueFilters = EMPTY_FILTERS, extra: StubRoute[] = []) => {
  const onSearch = vi.fn();
  const onReset = vi.fn();

  const view = renderWithProviders(
    <QueueFilterBar
      appliedFilters={appliedFilters}
      onSearch={onSearch}
      onTogglePendingOnly={vi.fn()}
      onReset={onReset}
    />,
    { fetch: createStubFetch([...extra, ...routes()]) },
  );

  return { onSearch, onReset, view, user: userEvent.setup() };
};

const itemBox = () => screen.getByLabelText(t.item);
const supplierBox = () => screen.getByLabelText(t.supplier);
const keywordBox = () => screen.getByLabelText(t.keyword);
const apply = () => screen.getByRole('button', { name: t.apply });

describe('QueueFilterBar — 조건은 골라서 넣는다', () => {
  it('품목은 칸에서 바로 검색해 고른다 — 창(팝업)이 열리지 않는다(#226)', async () => {
    const { onSearch, user } = renderBar();

    await user.click(itemBox());
    await screen.findByRole('searchbox', { name: messages.common.selectSearch });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await user.click(await screen.findByRole('option', { name: ITEM_LABEL }));
    await user.click(apply());

    expect(onSearch).toHaveBeenCalledWith({ itemId: 1001, supplierId: null, keyword: '' });
  });

  it('칸에서 고른 공급사를 조건으로 올린다 — 창(팝업)이 열리지 않는다(#226)', async () => {
    const { onSearch, user } = renderBar();

    await user.click(supplierBox());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await user.click(await screen.findByRole('option', { name: SUPPLIER_LABEL }));
    await user.click(apply());

    expect(onSearch).toHaveBeenCalledWith({ itemId: null, supplierId: 2002, keyword: '' });
  });

  it('「전체」를 고르면 공급사 조건을 푼다', async () => {
    const { onSearch, user } = renderBar({
      itemId: null,
      supplierId: 2002,
      keyword: '',
      pendingOnly: true,
      statusCode: null,
      overallJudgmentCode: null,
    });

    await waitFor(() => {
      expect(supplierBox()).toHaveTextContent(SUPPLIER_LABEL);
    });
    await user.click(supplierBox());
    await user.click(await screen.findByRole('option', { name: t.all }));
    await user.click(apply());

    expect(onSearch).toHaveBeenCalledWith({ itemId: null, supplierId: null, keyword: '' });
  });
});

describe('QueueFilterBar — 의뢰번호와 조회·초기화', () => {
  it('조회하면 채운 조건만 올린다', async () => {
    const { onSearch, user } = renderBar();

    await user.type(keywordBox(), 'IR-1');
    await user.click(apply());

    expect(onSearch).toHaveBeenCalledWith({ itemId: null, supplierId: null, keyword: 'IR-1' });
  });

  it('초기화는 치던 값도 함께 비운다', async () => {
    const { onReset, user } = renderBar();

    await user.type(keywordBox(), 'IR-1');
    await user.click(screen.getByRole('button', { name: t.reset }));

    expect(keywordBox()).toHaveValue('');
    expect(onReset).toHaveBeenCalledTimes(1);
  });
});
